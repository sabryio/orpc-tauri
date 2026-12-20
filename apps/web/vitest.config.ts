import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const pkg = (path: string) =>
	fileURLToPath(new URL(`../../packages/tauri-link/src/${path}`, import.meta.url));

/**
 * The demo is the only worked example in the repo, so it gets its own suite:
 * these tests run the demo's real contract through the real link against
 * Tauri's own `mockIPC`, which is the closest thing to the app without a Rust
 * binary.
 *
 * `@sabryio/orpc-tauri` is aliased to the workspace source rather than the
 * published package so the demo's tests exercise the code in this checkout.
 */
export default defineConfig({
	resolve: {
		alias: [
			{ find: /^@sabryio\/orpc-tauri\/link$/, replacement: pkg("link.export.ts") },
			{ find: /^@sabryio\/orpc-tauri\/meta$/, replacement: pkg("meta.export.ts") },
			{ find: /^@sabryio\/orpc-tauri$/, replacement: pkg("index.ts") },
			{ find: /^@\//, replacement: fileURLToPath(new URL("./src/", import.meta.url)) },
		],
	},
	test: {
		environment: "jsdom",
		setupFiles: ["./vitest.setup.ts"],
		include: ["src/**/*.test.{ts,tsx}"],
	},
});
