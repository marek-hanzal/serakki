import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { nodeImageAssetsPlugin } from "../plugin/nodeImageAssetsPlugin.ts";
import { StandaloneNodeViteConfig } from "./StandaloneNodeViteConfig.ts";

export default defineConfig({
	...StandaloneNodeViteConfig,
	plugins: [
		nodeImageAssetsPlugin(),
	],
	resolve: {
		alias: {
			...StandaloneNodeViteConfig.resolve.alias,
			"~shared": fileURLToPath(new URL("../../../../shared", import.meta.url)),
		},
	},
	build: {
		...StandaloneNodeViteConfig.build,
		ssr: fileURLToPath(new URL("../../serakki-cli/serakki.ts", import.meta.url)),
		outDir: fileURLToPath(new URL("../../../.out/cli", import.meta.url)),
		minify: true,
		rolldownOptions: {
			...StandaloneNodeViteConfig.build.rolldownOptions,
			output: {
				...StandaloneNodeViteConfig.build.rolldownOptions.output,
				codeSplitting: true,
			},
			external: [
				/^@jsquash\//,
				"@resvg/resvg-wasm",
				"fflate",
			],
		},
	},
});
