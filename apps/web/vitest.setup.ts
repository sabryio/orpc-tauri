import { randomFillSync } from "node:crypto";

/**
 * jsdom ships no WebCrypto, and both `@tauri-apps/api/mocks` and the demo's
 * own link context call into it. Same polyfill Tauri's testing guide uses.
 */
if (typeof globalThis.crypto?.getRandomValues !== "function") {
	Object.defineProperty(globalThis, "crypto", {
		value: {
			...(globalThis.crypto ?? {}),
			getRandomValues: <T extends ArrayBufferView | null>(buffer: T): T => {
				if (buffer) randomFillSync(buffer as NodeJS.ArrayBufferView);
				return buffer;
			},
		},
		configurable: true,
	});
}
