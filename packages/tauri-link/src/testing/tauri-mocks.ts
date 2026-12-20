import type { Channel } from "@tauri-apps/api/core";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";

/**
 * Tauri's own test doubles, wrapped so a test can assert what was *sent*.
 *
 * `mockIPC` intercepts `invoke` and installs the `__TAURI_INTERNALS__` shim the
 * rest of the API needs, which is also what makes `new Channel()` and `listen`
 * work outside a Tauri app. Two consequences worth knowing:
 *
 * - the handler is keyed by command name, so a mock that answers everything
 *   the same way cannot tell a wrong command from a right one. `invocations`
 *   records the command and args so tests can assert what was sent, not only
 *   what came back.
 * - state is global to the module, so `resetTauriMocks()` in `afterEach` is not
 *   optional: a listener or channel registered by one test otherwise serves the
 *   next one, which then passes on state it did not create.
 */
export interface TauriMock {
	/** Every invoke the link made, in order. */
	readonly invocations: Array<{ command: string; args?: Record<string, unknown> }>;
	/** Channels the link passed to a command, in creation order. */
	readonly channels: Array<Channel<unknown>>;
	/** The most recently created channel — the stream's live channel. */
	lastChannel(): Channel<unknown>;
}

export const installTauriMocks = (
	handler: (
		command: string,
		args: Record<string, unknown> | undefined,
		mock: TauriMock,
	) => unknown,
	options?: { shouldMockEvents?: boolean },
): TauriMock => {
	const invocations: TauriMock["invocations"] = [];
	const channels: TauriMock["channels"] = [];

	const mock: TauriMock = {
		invocations,
		channels,
		lastChannel: () => {
			const channel = channels.at(-1);
			if (!channel) throw new Error("no channel was created");
			return channel;
		},
	};

	mockIPC(
		(command, args) => {
			const record = args as Record<string, unknown> | undefined;
			invocations.push({ command, args: record });

			const candidate = record?.onEvent;
			if (candidate && typeof candidate === "object") {
				channels.push(candidate as Channel<unknown>);
			}

			return handler(command, record, mock) as never;
		},
		options?.shouldMockEvents === undefined
			? undefined
			: { shouldMockEvents: options.shouldMockEvents },
	);

	return mock;
};

/**
 * `clearMocks` removes the mocked functions but keeps the (now empty)
 * `__TAURI_INTERNALS__` object, and `mockIPC` only creates that object when it
 * is absent — so a later `new Channel()` finds no `transformCallback`. Drop the
 * whole object so the next install starts from nothing.
 */
export const resetTauriMocks = (): void => {
	clearMocks();
	const scope = globalThis as { window?: { __TAURI_INTERNALS__?: unknown } };
	if (scope.window) delete scope.window.__TAURI_INTERNALS__;
};
