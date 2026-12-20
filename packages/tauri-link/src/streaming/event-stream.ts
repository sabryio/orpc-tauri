import { Effect, type Stream } from "effect";
import type { StreamError } from "../errors.ts";
import type { TauriInvoker } from "../services/invoker.ts";
import { TauriListener } from "../services/listener.ts";
import { parseProgress } from "./progress.ts";
import type { ProgressInfo } from "./progress-types.ts";
import { attachEventMeta, type SseEvent } from "./sse-types.ts";
import {
	captureHandleAnnouncement,
	createQueueStream,
	forkInvoke,
	type ResourceRidSlot,
	type StreamLifecycle,
	streamTeardown,
} from "./stream-utils.ts";

/**
 * Configuration for SSE event streaming.
 */
export interface EventStreamConfig {
	/**
	 * Resolves the stream id for this call. An empty string means "global
	 * event names": nothing is injected into the invoke args, and every
	 * listener shares the app-wide `data` / `error` / `done` names.
	 */
	readonly streamId: () => string;
	readonly getEventNames: (streamId: string) => {
		readonly data: string;
		readonly error: string;
		readonly done: string;
	};
	/** Rust parameter that receives the stream id. Default `streamId`. */
	readonly streamIdParam?: string;
	/**
	 * Rust parameter that receives the event-name map. Only injected when the
	 * contract declared a custom `events` generator — otherwise the Rust side
	 * derives the names from the stream id.
	 */
	readonly eventNamesParam?: string;
}

/**
 * Creates an Effect.Stream that consumes SSE events from Tauri.
 *
 * DIP: Depends on TauriInvoker and TauriListener abstractions, not concrete Tauri API.
 * SRP: Single responsibility - orchestrating event listeners into a stream.
 *
 * Automatically cleans up all event listeners when the stream ends (via Scope).
 *
 * Progress parity with the channel transport: data-less `progress:` comment
 * envelopes fire `onProgress` and are never yielded as payload. Only parsed
 * when the consumer passed `onProgress` (zero work otherwise), mirroring
 * `channel-stream.ts`.
 */
export const createEventStream = <T>(
	command: string,
	input: unknown,
	config: EventStreamConfig,
	onProgress?: (info: ProgressInfo) => void,
	progressParser?: (comment: string) => ProgressInfo | undefined,
	lifecycle?: StreamLifecycle,
	onHandle?: (rid: number) => void,
): Stream.Stream<T, StreamError, TauriInvoker | TauriListener> =>
	createQueueStream<T, TauriInvoker | TauriListener>((emit) =>
		Effect.gen(function* () {
			const listener = yield* TauriListener;

			const streamId = config.streamId();
			const events = config.getEventNames(streamId);

			// Rust-resource lifecycle: `handle:<rid>` announcements ride the
			// comment of parity events; the slot feeds the teardown finalizer.
			const ridSlot: ResourceRidSlot = {};

			// Set up listeners that will push to the queue
			yield* listener.listen<SseEvent<T>>(events.data, (sseEvent) => {
				// Control envelope: first `handle:<rid>` announcement wins; a
				// comment-only envelope (no payload) is swallowed here.
				if (captureHandleAnnouncement(sseEvent.comment ?? "", ridSlot)) {
					// Duplex sessions observe the rid the moment the Rust side
					// announces it (duplicate announcements ignored by caller).
					if (ridSlot.rid !== undefined) onHandle?.(ridSlot.rid);
					if (sseEvent.data === undefined) return;
				}

				// Progress: data-less envelopes fire the callback, never
				// yielded. Payload-riding comments don't fire progress —
				// same precedence as the channel transport.
				if (sseEvent.data === undefined && onProgress !== undefined) {
					const info = progressParser
						? progressParser(sseEvent.comment ?? "")
						: parseProgress(sseEvent.comment ?? "");
					if (info) {
						onProgress(info);
						return;
					}
				}

				if (sseEvent.data !== undefined) {
					const value = sseEvent.data;
					attachEventMeta(value, sseEvent);
					emit.value(value);
				}
			});
			yield* listener.listen<unknown>(events.error, (errorPayload) =>
				emit.error({ streamId, cause: errorPayload }),
			);
			yield* listener.listen(events.done, () => emit.done());

			// Resource-backed streams: on abnormal exit (abort, failure, early
			// `.return()`), close the announced rid — cancels the Rust task.
			// Normal completion: Rust owns its lifecycle.
			yield* Effect.addFinalizer((exit) =>
				streamTeardown(ridSlot, lifecycle, exit),
			);

			// Start the stream by invoking the command (fork it so we don't
			// block). Stream parameters are injected here and only here — the
			// layer that owns the stream id also owns how it reaches Rust — so
			// a caller cannot end up with the same key injected twice under two
			// different names. The request context already rides inside `input`.
			const args: Record<string, unknown> = {
				...(input as Record<string, unknown>),
			};
			if (streamId !== "") {
				args[config.streamIdParam ?? "streamId"] = streamId;
				if (config.eventNamesParam !== undefined) {
					args[config.eventNamesParam] = events;
				}
			}

			yield* forkInvoke(command, args, (error) =>
				emit.error({ streamId, cause: error }),
			);
		}),
	);
