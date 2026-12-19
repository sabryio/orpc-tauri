import { oc } from "@orpc/contract";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ProcedureResolver } from "./resolvers/procedure-resolver.ts";

/**
 * The link's security model (README, "Security model") rests on one property
 * the link itself contributes: the route key the contract declares is the
 * command that gets invoked, verbatim, and an explicit `tauri.command`
 * override is the only thing that can change it.
 *
 * This does not make a renderer safe — any script in the webview can invoke
 * any registered command without the contract. It pins what the link does
 * promise: no silent case conversion or path handling between the two.
 */
describe("command derivation", () => {
	it("derives the command from the route key, verbatim", () => {
		const resolver = new ProcedureResolver({
			planet: {
				find_planet: oc.input(z.void()).output(z.void()),
			},
		});

		expect(
			Effect.runSync(resolver.extractCommandName(["planet", "find_planet"])),
		).toBe("find_planet");
	});

	it("lets an explicit command override win, and only that", () => {
		const resolver = new ProcedureResolver({
			desktop: {
				notify: {
					"~orpc": {
						meta: { "~tauri": { command: "plugin:notification|notify" } },
					},
				},
			},
		});

		expect(
			Effect.runSync(resolver.extractCommandName(["desktop", "notify"])),
		).toBe("plugin:notification|notify");
	});
});
