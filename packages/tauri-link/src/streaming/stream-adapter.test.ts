import { Effect, Stream } from "effect";
import { describe, expect, it } from "vitest";
import { StreamError, TimeoutError } from "../errors.ts";
import { streamToAsyncIterator } from "./stream-adapter.ts";

describe("streamToAsyncIterator", () => {
	it("should convert a simple stream to async iterator", async () => {
		const stream = Stream.make(1, 2, 3);
		const results: number[] = [];

		for await (const value of streamToAsyncIterator(stream)) {
			results.push(value);
		}

		expect(results).toEqual([1, 2, 3]);
	});

	it("should convert an empty stream", async () => {
		const stream = Stream.empty;
		const results: unknown[] = [];

		for await (const value of streamToAsyncIterator(stream)) {
			results.push(value);
		}

		expect(results).toEqual([]);
	});

	it("should handle stream with effects", async () => {
		const stream = Stream.fromIterable([1, 2, 3]).pipe(
			Stream.mapEffect((n) => Effect.succeed(n * 2)),
		);
		const results: number[] = [];

		for await (const value of streamToAsyncIterator(stream)) {
			results.push(value);
		}

		expect(results).toEqual([2, 4, 6]);
	});

	it("finishes teardown before the consumer's for-await returns", async () => {
		const order: string[] = [];
		// Async on purpose: the real teardown invokes Rust (close / cancel),
		// so a fire-and-forget cancel lets the consumer move on while the
		// close is still in flight.
		const stream = Stream.make(1, 2, 3).pipe(
			Stream.ensuring(
				Effect.promise(
					() =>
						new Promise<void>((resolve) =>
							setTimeout(() => {
								order.push("teardown");
								resolve();
							}, 10),
						),
				),
			),
		);

		for await (const value of streamToAsyncIterator(stream)) {
			order.push(`value:${value}`);
			break;
		}
		order.push("after");

		// A cancel that is fired but not awaited lets the consumer continue
		// (unmount, window close, app quit) while the close is still in flight.
		expect(order).toEqual(["value:1", "teardown", "after"]);
	});

	it("should propagate stream errors", async () => {
		const stream = Stream.make(1, 2).pipe(
			Stream.flatMap((n) =>
				n === 2 ? Stream.fail(new Error("test error")) : Stream.succeed(n),
			),
		);

		const results: number[] = [];

		await expect(
			(async () => {
				for await (const value of streamToAsyncIterator(stream)) {
					results.push(value);
				}
			})(),
		).rejects.toThrow("test error");

		expect(results).toEqual([1]);
	});

	describe("boundary error conversion", () => {
		it("converts StreamError causes to ORPCError with the original code", async () => {
			const stream = Stream.fail(
				new StreamError({
					cause: { code: "NOT_FOUND", message: "planet missing" },
				}),
			);

			await expect(
				(async () => {
					for await (const _ of streamToAsyncIterator(stream)) {
						// consumed by rejection
					}
				})(),
			).rejects.toMatchObject({
				code: "NOT_FOUND",
				message: "planet missing",
			});
		});

		it("converts TimeoutError to ORPCError('TIMEOUT')", async () => {
			const stream = Stream.fail(
				new TimeoutError({ operation: "download", timeout: 1000 }),
			);

			await expect(
				(async () => {
					for await (const _ of streamToAsyncIterator(stream)) {
						// consumed by rejection
					}
				})(),
			).rejects.toMatchObject({
				code: "TIMEOUT",
				message: "download timed out after 1000ms",
			});
		});

		it("wraps unknown stream errors as INTERNAL_SERVER_ERROR", async () => {
			const stream = Stream.fail({ unexpected: true });

			await expect(
				(async () => {
					for await (const _ of streamToAsyncIterator(stream)) {
						// consumed by rejection
					}
				})(),
			).rejects.toMatchObject({
				code: "INTERNAL_SERVER_ERROR",
			});
		});
	});

	it("should handle large streams", async () => {
		const stream = Stream.range(0, 99);
		const results: number[] = [];

		for await (const value of streamToAsyncIterator(stream)) {
			results.push(value);
		}

		expect(results.length).toBe(100);
		expect(results[0]).toBe(0);
		expect(results[99]).toBe(99);
	});

	it("should allow breaking out of iteration early", async () => {
		const stream = Stream.range(0, 100);
		const results: number[] = [];

		for await (const value of streamToAsyncIterator(stream)) {
			results.push(value);
			if (value === 5) break;
		}

		expect(results).toEqual([0, 1, 2, 3, 4, 5]);
	});
});
