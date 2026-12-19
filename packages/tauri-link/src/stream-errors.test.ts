import { asyncIteratorObject, oc } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { tauri } from "./metadata.ts";
import { TauriLink } from "./public-api.ts";
import { installTauriMocks, resetTauriMocks } from "./testing/tauri-mocks.ts";

afterEach(() => resetTauriMocks());

const contract = {
	raw: {
		raw_download: oc
			.meta(tauri.channel("on_event"))
			.input(z.object({ input: z.object({ path: z.string() }) }))
			.output(asyncIteratorObject(z.instanceof(ArrayBuffer))),
	},
};

/**
 * Rust demo commands report a failure as an SSE-style envelope:
 * `{ event: "error", data: { message } }`. Reading only `msg.error` dropped
 * the message and surfaced "Unknown error" to the consumer.
 */
describe("stream error envelopes", () => {
	it("keeps the message carried in an SSE-style error envelope", async () => {
		installTauriMocks((command, _args, m) => {
			if (command === "raw_download") {
				const channel = m.lastChannel();
				queueMicrotask(() =>
					channel.onmessage?.({
						event: "error",
						data: { message: "read error: disk" },
					}),
				);
				return new Promise(() => {});
			}
			return undefined;
		});

		const client = createORPCClient(
			new TauriLink(contract as never as Record<string, unknown>),
		);
		const iterator = (await client.raw.raw_download({
			input: { path: "/tmp/file" },
		})) as unknown as AsyncIterableIterator<ArrayBuffer>;

		await expect(
			(async () => {
				for await (const _ of iterator) {
					// drain
				}
			})(),
		).rejects.toThrow(/read error: disk/);
	});
});
