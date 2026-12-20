/**
 * `@tauri-apps/api/mocks` installs its fake on `window.__TAURI_INTERNALS__`,
 * so the test environment needs a `window`. Node has none; pointing it at
 * `globalThis` is enough and avoids pulling in jsdom for a package that only
 * needs the Tauri surface faked.
 */
if (typeof (globalThis as { window?: unknown }).window === "undefined") {
	(globalThis as { window?: unknown }).window = globalThis;
}
