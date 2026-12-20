import { Channel } from "@tauri-apps/api/core";
import { afterEach, describe, expect, it } from "vitest";
import { installTauriMocks, resetTauriMocks } from "./tauri-mocks.ts";

afterEach(() => resetTauriMocks());

/**
 * The mocks are module-global state, so the reset has to leave the internals
 * object usable for the next test's `new Channel()`.
 *
 * Measured, not assumed: with `resetTauriMocks` reduced to a plain
 * `clearMocks()`, both tests below still pass — `mockIPC` re-populates
 * `transformCallback` on every install, so the hardening in `resetTauriMocks`
 * is belt-and-braces rather than load-bearing. Kept as a contract test so a
 * future change to the mocks cannot quietly make one test depend on another's
 * state.
 */
describe("tauri mock state", () => {
	it("gives the first test a working Channel factory", () => {
		installTauriMocks(() => null);
		expect(() => new Channel()).not.toThrow();
	});

	it("gives the second test one too, with no state from the first", () => {
		installTauriMocks(() => null);
		expect(() => new Channel()).not.toThrow();
	});
});
