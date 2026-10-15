import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { StandaloneNodeViteConfig } from "./StandaloneNodeViteConfig.ts";

export default defineConfig({
	...StandaloneNodeViteConfig,
	build: {
		...StandaloneNodeViteConfig.build,
		ssr: fileURLToPath(new URL("../../web-preview/script/serve.ts", import.meta.url)),
	},
});
