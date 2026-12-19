import { asyncIteratorObject, oc } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { tauri } from "./metadata.ts";
import { TauriLink } from "./public-api.ts";
import { installTauriMocks, resetTauriMocks } from "./testing/tauri-mocks.ts";

afterEach(() => resetTauriMocks());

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

		// `shouldMockEvents` makes Tauri's own `listen` work outside the app,
		// so the listen transport is exercised for real rather than stubbed.
		installTauriMocks(
			(_command, args) => {
				captured = args;
				return new Promise(() => {});
			},
			{ shouldMockEvents: true },
		);
		const link = new TauriLink(contract as never as Record<string, unknown>);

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
