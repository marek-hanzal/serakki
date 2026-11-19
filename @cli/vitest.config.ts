import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			"~studio": fileURLToPath(new URL("../@studio/src", import.meta.url)),
			"~studio-electron": fileURLToPath(new URL("../@studio", import.meta.url)),
			"~cli": fileURLToPath(new URL("./src", import.meta.url)),
			"~": fileURLToPath(new URL("../@game/src", import.meta.url)),
		},
		dedupe: [
			"effect",
			"vitest",
		],
	},
	test: {
		include: [
			"test/**/*.test.ts",
		],
		environment: "node",
		testTimeout: 10_000,
		restoreMocks: true,
		unstubEnvs: true,
		unstubGlobals: true,
	},
});
