import type { AnyORPCError } from "@orpc/client";
import * as orpcClient from "@orpc/client";

/**
 * `@orpc/client` renamed `COMMON_ERROR_STATUS_MAP` to `COMMON_ERROR_STATUSES`
 * in 2.0.0-beta.55 (middleapi/orpc#2550) with no deprecated alias, so a static
 * named import of either name throws on the other beta. The package must load
 * against whatever client the *app* installs, so the value is read off the
 * namespace instead of being bound at compile time.
 */
const ORPCError = orpcClient.ORPCError;

/**
 * Converts Effect errors and Tauri error payloads to ORPCError.
 *
 * Ordering matters: an `ORPCError` already has `code` and `message` strings,
 * so the Tauri-payload branch below would match it first and rebuild it,
 * silently rewriting its code and dropping its `cause`. The identity check
 * therefore runs before the payload check.
 *
 * The Rust side owns the error codes: `AppError` serializes
 * `{ defined, code, message, data }` and the contract declares the same codes
 * in `.errors(...)`. Over IPC there is no HTTP status to map to, so the code
 * and data cross the boundary verbatim — rewriting them is what breaks
 * `isDefinedError` and `switch (error.code)` on the consumer side.
 */
export function toORPCError(error: unknown): AnyORPCError {
	// Timeout budget exceeded (tauri.timeout meta)
	if (
		error &&
		typeof error === "object" &&
		"_tag" in error &&
		error._tag === "TimeoutError"
	) {
		const timeoutError = error as unknown as {
			operation: string;
			timeout: number;
			message: string;
		};

		return new ORPCError("TIMEOUT", {
			message: timeoutError.message,
			data: {
				operation: timeoutError.operation,
				timeout: timeoutError.timeout,
			},
		});
	}

	// Consumer cancellation (pre-invoke or mid-stream abort)
	if (
		error &&
		typeof error === "object" &&
		"_tag" in error &&
		error._tag === "AbortError"
	) {
		const abortError = error as unknown as { reason?: string };

		return new ORPCError("CLIENT_CLOSED_REQUEST", {
			message: abortError.reason ?? "Request aborted",
		});
	}

	// Unwrap Effect errors to get the original Tauri error
	const unwrapped =
		error &&
		typeof error === "object" &&
		"cause" in error &&
		error.cause !== undefined
			? error.cause
			: error;

	// Already an ORPCError — raised by a custom `invoke`, a middleware, or an
	// earlier boundary. Pass it through untouched.
	if (unwrapped instanceof ORPCError) {
		return unwrapped;
	}

	// Tauri error payload: {code, message, data?, defined?}
	if (
		typeof unwrapped === "object" &&
		unwrapped !== null &&
		"code" in unwrapped &&
		typeof unwrapped.code === "string" &&
		"message" in unwrapped &&
		typeof (unwrapped as Record<string, unknown>).message === "string"
	) {
		const tauriError = unwrapped as {
			code: string;
			message: string;
			data?: unknown;
			defined?: boolean;
		};

		const orpcError = new ORPCError(tauriError.code, {
			message: tauriError.message,
			data: tauriError.data,
		});

		// Preserve 'defined' flag for contract-defined errors. Plain
		// assignment: `defined` is an ordinary writable property on
		// ORPCError and the library may still want to touch it.
		if (tauriError.defined === true) {
			(orpcError as unknown as { defined: boolean }).defined = true;
		}

		return orpcError;
	}

	// A payload that carries a message but no code (an SSE-style error
	// envelope from a Rust stream, for example). Surface the message rather
	// than degrading to "Unknown error".
	if (
		typeof unwrapped === "object" &&
		unwrapped !== null &&
		"message" in unwrapped &&
		typeof (unwrapped as Record<string, unknown>).message === "string" &&
		(unwrapped as { message: string }).message.trim() !== ""
	) {
		return new ORPCError("INTERNAL_SERVER_ERROR", {
			message: (unwrapped as { message: string }).message,
			cause: unwrapped,
		});
	}

	// Tauri rejects commands with the raw serialized payload — often a JSON
	// string of the Rust error. Parse it so the tauriError branch above could
	// have handled it (recursive call), else surface the text verbatim.
	if (typeof unwrapped === "string") {
		const trimmed = unwrapped.trim();
		if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
			try {
				return toORPCError(JSON.parse(trimmed));
			} catch {
				// Not JSON — the plain text is the message.
			}
		}
		return new ORPCError("INTERNAL_SERVER_ERROR", {
			message: unwrapped,
			cause: unwrapped,
		});
	}

	// Generic error fallback
	if (unwrapped instanceof Error) {
		return new ORPCError("INTERNAL_SERVER_ERROR", {
			message: describeError(unwrapped),
			cause: unwrapped,
		});
	}

	return new ORPCError("INTERNAL_SERVER_ERROR", {
		message: "Unknown error",
		cause: unwrapped,
	});
}

/**
 * Effect's `Data.TaggedError` classes carry context in structured fields
 * (`path`, `command`, `streamId`, `cause`), not in `.message` — an
 * empty-message `Error` instance used to surface through the IPC boundary
 * as a blank ORPCError. Render whatever diagnostic material exists.
 */
function describeError(error: Error): string {
	if (error.message) return error.message;

	const fields = error as unknown as Record<string, unknown>;
	const tag =
		typeof fields._tag === "string" ? fields._tag : error.name || "Error";

	const cause = fields.cause;
	if (cause !== undefined && cause !== null) {
		const rendered = typeof cause === "string" ? cause : JSON.stringify(cause);
		if (rendered) return `${tag}: ${rendered}`;
	}

	const extras: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(fields)) {
		if (key === "_tag" || key === "cause" || key.startsWith("_")) continue;
		if (value !== undefined) extras[key] = value;
	}
	const extrasJson = Object.keys(extras).length ? JSON.stringify(extras) : "";

	return extrasJson ? `${tag} ${extrasJson}` : tag;
}
