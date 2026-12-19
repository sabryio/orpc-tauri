import { ORPCError } from "@orpc/client";
import { describe, expect, it } from "vitest";
import { toORPCError } from "./error-converter.ts";

/**
 * The Rust side is the source of truth for the error codes a contract
 * declares (`AppError` serializes `{ defined, code, message, data }`). The
 * link's job is to carry that code and data across the IPC boundary
 * unchanged, so `isDefinedError` and `switch (error.code)` work.
 */
describe("toORPCError", () => {
	it("passes a declared code and its data through unchanged", () => {
		// The demo contract declares `INTERNAL: { data: { msg } }` and Rust
		// serializes exactly this payload (src-tauri/src/types/errors.rs).
		const error = toORPCError({
			defined: true,
			code: "INTERNAL",
			message: "Internal error: boom",
			data: { msg: "boom" },
		});

		expect(error.code).toBe("INTERNAL");
		expect(error.data).toEqual({ msg: "boom" });
		expect(error.defined).toBe(true);
	});

	it("leaves `defined` writable so the library can still own the field", () => {
		const error = toORPCError({
			defined: true,
			code: "NOT_FOUND",
			message: "missing",
		});

		const descriptor = Object.getOwnPropertyDescriptor(error, "defined");
		expect(descriptor?.writable).toBe(true);
		expect(descriptor?.configurable).toBe(true);
	});

	it("keeps a non-standard code instead of rewriting it", () => {
		const error = toORPCError({
			defined: true,
			code: "QUOTA_EXCEEDED",
			message: "no quota",
			data: { limit: 3 },
		});

		expect(error.code).toBe("QUOTA_EXCEEDED");
		expect(error.data).toEqual({ limit: 3 });
	});

	it("returns an ORPCError that already crossed a boundary untouched", () => {
		const original = new ORPCError("PLANET_EXISTS", {
			status: 409,
			message: "dup",
			data: { id: 1 },
		});

		expect(toORPCError(original)).toBe(original);
	});

	it("returns an Effect-wrapped ORPCError untouched", () => {
		const original = new ORPCError("CONFLICT", {
			status: 409,
			message: "conflict",
		});

		expect(toORPCError({ cause: original })).toBe(original);
	});
});
