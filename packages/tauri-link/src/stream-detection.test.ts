import { describe, expect, it } from "vitest";
import { ProcedureResolver } from "./resolvers/procedure-resolver.ts";

/**
 * Streaming detection reads a symbol oRPC puts on the output schema's
 * `~standard` object. Its description is internal, so matching the whole
 * string means a rename silently turns every stream into a unary call —
 * the client then receives a non-iterator where it expects one.
 */
const procedureWithSymbol = (description: string) => ({
	"~orpc": {
		outputSchemas: [{ "~standard": { [Symbol(description)]: {} } }],
	},
});

describe("streaming detection", () => {
	it("recognizes the current oRPC symbol", () => {
		const resolver = new ProcedureResolver({
			p: { s: procedureWithSymbol("ORPC_ASYNC_ITERATOR_OBJECT_SCHEMA_DETAILS") },
		});
		expect(resolver.isStreaming(["p", "s"])).toBe(true);
	});

	it("still recognizes it when oRPC renames the symbol description", () => {
		const resolver = new ProcedureResolver({
			p: { s: procedureWithSymbol("ORPC_ASYNC_ITERATOR_SCHEMA") },
		});
		expect(resolver.isStreaming(["p", "s"])).toBe(true);
	});

	it("does not treat a plain output schema as streaming", () => {
		const resolver = new ProcedureResolver({
			p: { s: { "~orpc": { outputSchemas: [{ "~standard": {} }] } } },
		});
		expect(resolver.isStreaming(["p", "s"])).toBe(false);
	});
});
