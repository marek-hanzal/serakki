import { fileURLToPath } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { defineConfig } from "vite";
import { HostedBrowserViteConfig } from "../../src/application-build/config/HostedBrowserViteConfig.ts";

export default defineConfig({
	...HostedBrowserViteConfig,
	root: fileURLToPath(new URL(".", import.meta.url)),
	preview: {
		...HostedBrowserViteConfig.preview,
		host: "127.0.0.1",
	},
	plugins: [
		tanstackStart({
			router: {
				routesDirectory: "./@routes",
				generatedRouteTree: "./_route.ts",
				tmpDir: "../../.out/cache/studio-router",
				quoteStyle: "double",
			},
			spa: {
				enabled: true,
				maskPath: "/_shell",
			},
		}),
		...(HostedBrowserViteConfig.plugins ?? []),
	],
});
