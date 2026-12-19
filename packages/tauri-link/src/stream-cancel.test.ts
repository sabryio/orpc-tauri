import { asyncIteratorObject, oc } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { tauri } from "./metadata";
import { TauriLink } from "./public-api";

vi.mock("@tauri-apps/api/core", async (importOriginal) => {
	const actual = (await importOriginal()) as Record<string, unknown>;
	const createdChannels: Array<{ onmessage: ((msg: unknown) => void) | null }> =
		[];
	class MockChannel {
		onmessage: ((msg: unknown) => void) | null = null;
		constructor() {
			createdChannels.push(this);
		}
	}
	return { ...actual, Channel: MockChannel, createdChannels };
});

const lastChannel = async (): Promise<{
	onmessage: ((msg: unknown) => void) | null;
}> => {
	const core = (await import("@tauri-apps/api/core")) as unknown as {
		createdChannels: Array<{ onmessage: ((msg: unknown) => void) | null }>;
	};
	return core.createdChannels.at(-1)!;
};

/**
 * A stream that announces no `handle:<rid>` has no resource to close, so an
 * early exit used to stop at the client: the Rust task kept running with
 * nowhere to send. `tauri.cancel(command)` names a Rust command the link
 * invokes on abnormal teardown, which is the only server-side stop available
 * for a command that does not register a resource.
 */
const contract = {
	feed: {
		watch: oc
			.meta(tauri.channel("on_event"), tauri.cancel("watch_cancel"))
			.input(z.object({ input: z.object({ topic: z.string() }) }))
			.output(asyncIteratorObject(z.object({ n: z.number() }))),
	},
};

describe("stream cancellation without a resource handle", () => {
	it("invokes the declared cancel command when the consumer leaves early", async () => {
		const invocations: Array<{ command: string; args?: unknown }> = [];

		const link = new TauriLink(contract as never as Record<string, unknown>, {
			invoke: async <T>(command: string, args?: Record<string, unknown>) => {
				invocations.push({ command, args });
				if (command === "watch_cancel") return undefined as T;
				const channel = await lastChannel();
				queueMicrotask(() => {
					channel.onmessage?.({ event: "message", data: { n: 1 } });
				});
				return new Promise<T>(() => {});
			},
		});

		const client = createORPCClient(link);
		const iterator = (await client.feed.watch({
			input: { topic: "prices" },
		})) as unknown as AsyncIterableIterator<{ n: number }>;

		for await (const value of iterator) {
			expect(value).toEqual({ n: 1 });
			break;
		}

		const cancel = invocations.find((c) => c.command === "watch_cancel");
		expect(cancel).toBeDefined();
		// The request the stream was started with (input + context), so the
		// Rust command can find the task it is asked to stop — but never the
		// Channel, which cannot cross back over IPC.
		expect(cancel?.args).toMatchObject({ input: { topic: "prices" } });
		expect(cancel?.args).not.toHaveProperty("onEvent");
	});
});
