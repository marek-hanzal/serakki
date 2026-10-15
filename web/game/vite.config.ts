import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { HostedBrowserViteConfig } from "../../src/application-build/config/HostedBrowserViteConfig.ts";

export default defineConfig({
	...HostedBrowserViteConfig,
	root: fileURLToPath(new URL(".", import.meta.url)),
});
