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
		const link = new TauriLink(contract as never as Record<string, unknown>, {
			invoke: async <T>(command: string) => {
				if (command === "raw_download") {
					const channel = await lastChannel();
					queueMicrotask(() =>
						channel.onmessage?.({
							event: "error",
							data: { message: "read error: disk" },
						}),
					);
					return new Promise<T>(() => {});
				}
				return undefined as T;
			},
		});

		const client = createORPCClient(link);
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
