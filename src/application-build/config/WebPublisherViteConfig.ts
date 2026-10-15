import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { StandaloneNodeViteConfig } from "./StandaloneNodeViteConfig.ts";

export default defineConfig({
	...StandaloneNodeViteConfig,
	build: {
		...StandaloneNodeViteConfig.build,
		ssr: fileURLToPath(new URL("../../web-deployment/script/publish.ts", import.meta.url)),
	},
});
