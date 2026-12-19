import { asyncIteratorObject, oc } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { tauri } from "./metadata";
import { TauriLink } from "./public-api";

vi.mock("@tauri-apps/api/event", () => ({
	listen: async () => () => {},
}));

/**
 * Stream parameters belong to exactly one layer. When both the public API and
 * the event-stream layer injected them, a contract with a custom id/events
 * name sent BOTH the custom keys and the hardcoded `streamId` / `eventNames`,
 * so the Rust command received a shape nobody declared.
 */
const contract = {
	feed: {
		watch: oc
			.meta(
				tauri.transport({
					kind: "listen",
					id: { name: "my_stream", value: "s-1" },
					events: {
						name: "my_events",
						generator: (streamId: string) => ({
							data: `${streamId}:data`,
							error: `${streamId}:error`,
							done: `${streamId}:done`,
						}),
					},
				}),
			)
			.input(z.object({ input: z.object({ topic: z.string() }) }))
			.output(asyncIteratorObject(z.object({ n: z.number() }))),
	},
};

describe("listen stream parameters", () => {
	it("injects the declared parameter names once, and nothing else", async () => {
		let captured: Record<string, unknown> | undefined;

		const link = new TauriLink(contract as never as Record<string, unknown>, {
			invoke: async <T>(_command: string, args?: Record<string, unknown>) => {
				captured = args;
				return new Promise<T>(() => {});
			},
		});

		const client = createORPCClient(link);
		const iterator = (await client.feed.watch({
			input: { topic: "prices" },
		})) as unknown as AsyncIterableIterator<{ n: number }>;
		// The stream never completes; only the invoke args matter here.
		const pull = iterator.next().catch(() => {});
		await new Promise((resolve) => setTimeout(resolve, 20));
		void pull;

		expect(captured).toMatchObject({
			input: { topic: "prices" },
			my_stream: "s-1",
			my_events: {
				data: "s-1:data",
				error: "s-1:error",
				done: "s-1:done",
			},
		});
		expect(captured).not.toHaveProperty("streamId");
		expect(captured).not.toHaveProperty("eventNames");
	});
});
