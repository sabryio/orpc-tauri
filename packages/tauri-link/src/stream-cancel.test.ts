import { asyncIteratorObject, oc } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { tauri } from "./metadata.ts";
import { TauriLink } from "./public-api.ts";
import { installTauriMocks, resetTauriMocks } from "./testing/tauri-mocks.ts";

afterEach(() => resetTauriMocks());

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
		const mock = installTauriMocks((command, _args, m) => {
			if (command === "watch_cancel") return undefined;
			if (command === "watch") {
				const channel = m.lastChannel();
				queueMicrotask(() => {
					channel.onmessage?.({ event: "message", data: { n: 1 } });
				});
				return new Promise(() => {});
			}
			return undefined;
		});

		const client = createORPCClient(
			new TauriLink(contract as never as Record<string, unknown>),
		);
		const iterator = (await client.feed.watch({
			input: { topic: "prices" },
		})) as unknown as AsyncIterableIterator<{ n: number }>;

		for await (const value of iterator) {
			expect(value).toEqual({ n: 1 });
			break;
		}

		const cancel = mock.invocations.find((c) => c.command === "watch_cancel");
		expect(cancel).toBeDefined();
		// The request the stream was started with (input + context), so the
		// Rust command can find the task it is asked to stop — but never the
		// Channel, which cannot cross back over IPC.
		expect(cancel?.args).toMatchObject({ input: { topic: "prices" } });
		expect(cancel?.args).not.toHaveProperty("onEvent");
	});
});
