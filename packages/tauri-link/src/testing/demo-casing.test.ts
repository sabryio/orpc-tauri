import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Cross-language casing guard for the demo app.
 *
 * Tauri camelCases *top-level* command arguments, but the fields of an
 * `input` struct go straight to serde, which is case-sensitive and, without
 * `deny_unknown_fields`, silently ignores an unknown key. Send
 * `{ input: { totalBytes: 1024 } }` against a struct declaring `total_bytes`
 * and the command runs with the default instead of failing — the worst kind
 * of bug, because nothing is reported.
 *
 * So the rule is: input struct fields are snake_case on the wire, matching
 * the Zod schema exactly, and every input struct rejects unknown fields.
 */
const demoRoot = resolve(__dirname, "../../../../apps/web");
const rustRoot = join(demoRoot, "src-tauri/src");
const contractPath = join(demoRoot, "src/rpc/contract.ts");

const walk = (dir: string): string[] =>
	readdirSync(dir).flatMap((entry) => {
		const full = join(dir, entry);
		return statSync(full).isDirectory()
			? walk(full)
			: full.endsWith(".rs")
				? [full]
				: [];
	});

interface RustInput {
	readonly name: string;
	readonly file: string;
	readonly fields: string[];
	readonly deniesUnknown: boolean;
}

const rustInputs = (): RustInput[] => {
	const found: RustInput[] = [];
	for (const file of walk(rustRoot)) {
		const source = readFileSync(file, "utf8");
		const pattern = /((?:#\[[^\]]*\]\s*)*)pub struct (\w*Input)\s*\{([^}]*)\}/g;
		for (const match of source.matchAll(pattern)) {
			const [, attributes, name, body] = match;
			found.push({
				name: name!,
				file: file.replace(`${demoRoot}/`, ""),
				fields: [...(body ?? "").matchAll(/pub (\w+):/g)].map((m) => m[1]!),
				deniesUnknown: (attributes ?? "").includes("deny_unknown_fields"),
			});
		}
	}
	return found;
};

/** Every `z.object({ ... })` in the contract, as a list of top-level keys. */
const zodObjectKeys = (): string[][] => {
	const source = readFileSync(contractPath, "utf8");
	const keys: string[][] = [];
	for (let i = source.indexOf("z.object({"); i !== -1; i = source.indexOf("z.object({", i + 1)) {
		const start = i + "z.object({".length;
		let depth = 1;
		let end = start;
		while (end < source.length && depth > 0) {
			const char = source[end];
			if (char === "{") depth++;
			else if (char === "}") depth--;
			end++;
		}
		const body = source.slice(start, end - 1);
		// Top-level keys only: `name:` at depth 0 within this object.
		const topLevel: string[] = [];
		let localDepth = 0;
		for (const line of body.split("\n")) {
			const trimmed = line.trim();
			const key = /^([A-Za-z_][\w]*)\s*:/.exec(trimmed);
			if (localDepth === 0 && key) topLevel.push(key[1]!);
			for (const char of trimmed) {
				if (char === "{" || char === "(" || char === "[") localDepth++;
				else if (char === "}" || char === ")" || char === "]") localDepth--;
			}
		}
		if (topLevel.length > 0) keys.push(topLevel);
	}
	return keys;
};

describe.skipIf(!existsSync(demoRoot))("demo input casing", () => {
	it("declares at least one input struct (the guard is looking at real code)", () => {
		expect(rustInputs().length).toBeGreaterThan(5);
	});

	it("rejects unknown fields on every input struct", () => {
		const missing = rustInputs()
			.filter((input) => !input.deniesUnknown)
			.map((input) => `${input.file}: ${input.name}`);

		expect(missing).toEqual([]);
	});

	it("matches each input struct's fields to a Zod input object exactly", () => {
		const objects = zodObjectKeys().map((keys) => [...keys].sort().join(","));
		const mismatched = rustInputs()
			.filter(
				(input) =>
					!objects.includes([...input.fields].sort().join(",")),
			)
			.map((input) => `${input.name} (${input.fields.join(", ")})`);

		expect(mismatched).toEqual([]);
	});
});
