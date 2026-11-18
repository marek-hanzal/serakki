import { fileURLToPath } from "node:url";
import type { UserConfig } from "vite";

/** Standalone Node programs bundle their dependencies; runtime externals stay explicit. */
export const StandaloneNodeViteConfig = {
	envDir: false,
	publicDir: false,
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("../../", import.meta.url)),
		},
	},
	ssr: {
		noExternal: true,
	},
	build: {
		target: "node24",
		minify: false,
		emitAssets: true,
		rolldownOptions: {
			output: {
				entryFileNames: "[name].mjs",
				codeSplitting: false,
			},
		},
	},
} satisfies UserConfig;
