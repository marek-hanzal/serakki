import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { StandaloneNodeViteConfig } from "./StandaloneNodeViteConfig.ts";

/** A standalone Node runner is built with the API; only deployment receives its database URL. */
export default defineConfig({
	...StandaloneNodeViteConfig,
	build: {
		...StandaloneNodeViteConfig.build,
		ssr: fileURLToPath(new URL("../../database-migration/script/migrate.ts", import.meta.url)),
		rolldownOptions: {
			...StandaloneNodeViteConfig.build.rolldownOptions,
			external: [
				"pg-native",
			],
		},
	},
});
