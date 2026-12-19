import { asyncIteratorObject, oc } from "@orpc/contract";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { tauri } from "./metadata.ts";
import { DuplexSessionIterator, TauriLink } from "./public-api.ts";
import { installTauriMocks, resetTauriMocks } from "./testing/tauri-mocks.ts";

afterEach(() => resetTauriMocks());

const contract = {
	chat: {
		chat_session: oc
			.meta(tauri.channel("on_event"), tauri.resource())
			.input(z.object({ input: z.object({ room: z.string() }) }))
			.output(asyncIteratorObject(z.object({ text: z.string() }))),
		chat_session_send: oc
			.input(
				z.object({
					input: z.object({
						handle: z.object({ rid: z.number() }),
						text: z.string(),
					}),
				}),
			)
			.output(z.void()),
	},
};

const makeLink = (
	session: (mock: ReturnType<typeof installTauriMocks>) => void,
) => {
	const mock = installTauriMocks((command, _args, m) => {
		if (command === "chat_session") {
			session(m);
			return new Promise(() => {});
		}
		return undefined;
	});
	return { link: new TauriLink(contract as never as Record<string, unknown>), mock };
};

describe("duplex edges", () => {
	it("does not fabricate an input courier when no startInput was given", async () => {
		const { link, mock } = makeLink((m) => {
			const channel = m.lastChannel();
			channel.onmessage?.({ comment: "handle:3" });
			channel.onmessage?.({ event: "message", data: { text: "hello" } });
		});

		const session = await link.duplex(
			["chat", "chat_session"],
			{ send: ["chat", "chat_session_send"] },
			{},
		);
		await session.next();

		const start = mock.invocations.find((i) => i.command === "chat_session");
		expect(start).toBeDefined();
		// A Rust command with no parameters must not be handed `input: null`.
		expect(start?.args).not.toHaveProperty("input");
		await session.return?.();
	});

	it("removes its abort listener when the session ends", async () => {
		const controller = new AbortController();
		const add = vi.spyOn(controller.signal, "addEventListener");
		const remove = vi.spyOn(controller.signal, "removeEventListener");

		const { link } = makeLink((m) => {
			const channel = m.lastChannel();
			channel.onmessage?.({ comment: "handle:4" });
			channel.onmessage?.({ event: "message", data: { text: "hi" } });
		});

		const session = await link.duplex(
			["chat", "chat_session"],
			{ send: ["chat", "chat_session_send"] },
			{ startInput: { room: "lobby" }, signal: controller.signal },
		);

		for await (const message of session) {
			expect(message).toEqual({ text: "hi" });
			break;
		}

		const handler = add.mock.calls[0]?.[1];
		expect(handler).toBeDefined();
		// A page-lifetime signal would otherwise accumulate one closure per
		// session, each holding the whole session alive.
		expect(remove).toHaveBeenCalledWith("abort", handler);
	});

	it("settles queued sends when throw() falls back to a completed session", async () => {
		const settled: string[] = [];
		// An iterator with no `throw` — the fallback path in the session
		// wrapper, reached when the inner iterator is not a generator.
		const inner = {
			next: async () => ({ done: false, value: { text: "first" } }),
			[Symbol.asyncIterator]() {
				return this;
			},
		} as unknown as AsyncIterableIterator<{ text: string }>;

		// Mirrors `duplex`: the rid deferred rejects on any terminal state.
		let rejectRid!: (error: unknown) => void;
		const rid = new Promise<number>((_, reject) => {
			rejectRid = reject;
		});
		const session = new DuplexSessionIterator<{ text: string }, { text: string }>(
			inner,
			() => rid,
			async () => {},
			(error) => {
				settled.push(String((error as Error)?.message ?? "closed"));
				rejectRid(error ?? new Error("Duplex session closed"));
			},
		);

		const queued = session.send({ text: "hi" }).then(
			() => "resolved",
			() => "rejected",
		);
		await session.throw(new Error("consumer threw"));
		const outcome = await Promise.race([
			queued,
			new Promise((resolve) => setTimeout(() => resolve("hung"), 100)),
		]);

		expect(settled.length).toBeGreaterThan(0);
		expect(outcome).toBe("rejected");
	});
});
