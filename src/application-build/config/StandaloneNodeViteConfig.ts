import { fileURLToPath } from "node:url";
import type { UserConfig } from "vite";

/** Deployment tools are self-contained Node programs built before credentials are loaded. */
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
		rolldownOptions: {
			output: {
				entryFileNames: "[name].mjs",
				codeSplitting: false,
			},
		},
	},
} satisfies UserConfig;
