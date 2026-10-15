import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { HostedBrowserViteConfig } from "../../src/application-build/config/HostedBrowserViteConfig.ts";

export default defineConfig({
	...HostedBrowserViteConfig,
	root: fileURLToPath(new URL(".", import.meta.url)),
	plugins: [
		tanstackStart({
			router: {
				routesDirectory: "./@routes",
				generatedRouteTree: "./_route.ts",
				tmpDir: "../../.out/cache/game-router",
				quoteStyle: "double",
			},
			spa: {
				enabled: true,
			},
			sitemap: {
				enabled: false,
			},
		}),
		...(HostedBrowserViteConfig.plugins ?? []),
	],
});
