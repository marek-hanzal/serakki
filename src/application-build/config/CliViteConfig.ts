import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { StandaloneNodeViteConfig } from "./StandaloneNodeViteConfig.ts";

export default defineConfig({
	...StandaloneNodeViteConfig,
	resolve: {
		alias: {
			...StandaloneNodeViteConfig.resolve.alias,
			"~shared": fileURLToPath(new URL("../../../shared", import.meta.url)),
		},
	},
	build: {
		...StandaloneNodeViteConfig.build,
		ssr: fileURLToPath(new URL("../../serakki-cli/serakki.ts", import.meta.url)),
		outDir: fileURLToPath(new URL("../../../.out/cli", import.meta.url)),
		minify: true,
		rolldownOptions: {
			...StandaloneNodeViteConfig.build.rolldownOptions,
			external: [
				"sharp",
				"fflate",
			],
		},
	},
});
