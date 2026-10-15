import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/** A standalone Node runner is built with the API; only deployment receives its database URL. */
export default defineConfig({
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
		ssr: fileURLToPath(new URL("../../database-migration/script/migrate.ts", import.meta.url)),
		target: "node24",
		minify: false,
		rolldownOptions: {
			external: [
				"pg-native",
			],
			output: {
				entryFileNames: "migrate.mjs",
				codeSplitting: false,
			},
		},
	},
});
