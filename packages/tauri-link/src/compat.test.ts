import { oc } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { TauriLink } from "./public-api.ts";

/**
 * The package must work against whatever `@orpc/client` the *app* installs —
 * the README's promise that peers resolve from the app's single copy. oRPC
 * renamed `COMMON_ERROR_STATUS_MAP` to `COMMON_ERROR_STATUSES` in
 * 2.0.0-beta.55 with no deprecated alias, so a static named import of either
 * name breaks on the other beta. These tests run on whichever beta is
 * installed and fail loudly if the package only works on one of them.
 */
const contract = {
  planet: {
    find_planet: oc
      .input(z.object({ input: z.object({ id: z.number().int() }) }))
      .output(z.object({ id: z.number().int(), name: z.string() })),
  },
};

describe("oRPC client compatibility", () => {
	it("imports and round-trips a call on the installed @orpc/client", async () => {
		const client = createORPCClient(
			new TauriLink(contract, {
				invoke: async (_command, args) => ({
					id: (args?.input as { id: number }).id,
					name: "Alderaan",
				}),
			}),
		);

		await expect(
			client.planet.find_planet({ input: { id: 7 } }),
		).resolves.toEqual({ id: 7, name: "Alderaan" });
	});

	it("converts a Rust error payload on the installed @orpc/client", async () => {
		const client = createORPCClient(
			new TauriLink(contract, {
				invoke: async () => {
					throw { code: "NOT_FOUND", message: "planet missing" };
				},
			}),
		);

		await expect(
			client.planet.find_planet({ input: { id: 1 } }),
		).rejects.toMatchObject({ code: "NOT_FOUND", message: "planet missing" });
	});
});
