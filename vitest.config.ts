import { fileURLToPath } from "node:url";
import { legalMarkdownPlugin } from "./src/site-build/plugin/legalMarkdownPlugin.ts";
import { defineConfig } from "vitest/config";
import { viteYamlPluginFn } from "./src/application-build/plugin/viteYamlPluginFn.ts";
import { registrationArtworkPlugin } from "./src/application-build/plugin/registrationArtworkPlugin.ts";

export default defineConfig({
	plugins: [
		legalMarkdownPlugin,
		viteYamlPluginFn(),
		registrationArtworkPlugin,
	],
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("./src", import.meta.url)),
			"~electron": fileURLToPath(new URL("./electron", import.meta.url)),
			"~shared": fileURLToPath(new URL("./shared", import.meta.url)),
			"~test": fileURLToPath(new URL("./test", import.meta.url)),
		},
	},
	test: {
		clearMocks: true,
		environment: "node",
		fileParallelism: true,
		isolate: true,
		include: [
			"test/**/*.test.{ts,tsx}",
		],
		maxWorkers: "100%",
		pool: "threads",
		restoreMocks: true,
		setupFiles: [
			"./test/setup.ts",
		],
		testTimeout: 10_000,
		unstubEnvs: true,
		unstubGlobals: true,
		watch: false,
	},
});
