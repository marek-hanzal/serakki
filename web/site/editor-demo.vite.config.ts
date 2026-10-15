import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { defineConfig } from "vite";
import { HostedBrowserViteConfig } from "../../src/application-build/config/HostedBrowserViteConfig.ts";

export default defineConfig({
	...HostedBrowserViteConfig,
	root: fileURLToPath(new URL(".", import.meta.url)),
	base: "/editor-demo/",
	define: {
		__WEBSITE_PLAYGROUND__: readFileSync(
			new URL("../../.out/website-playground/data.json", import.meta.url),
			"utf8",
		),
	},
	plugins: [
		tanstackStart({
			srcDirectory: "src/editor-demo",
			router: {
				routesDirectory: "./@routes",
				generatedRouteTree: "./_route.ts",
				tmpDir: "../../.out/cache/editor-demo-router",
				quoteStyle: "double",
			},
			spa: {
				enabled: false,
			},
			prerender: {
				enabled: true,
				autoStaticPathsDiscovery: false,
				crawlLinks: false,
				failOnError: true,
			},
			pages: [
				{
					path: "/editor-demo/",
				},
			],
			sitemap: {
				enabled: false,
			},
		}),
		...(HostedBrowserViteConfig.plugins ?? []),
	],
	build: {
		...HostedBrowserViteConfig.build,
		outDir: fileURLToPath(new URL("../../.out/website-editor", import.meta.url)),
		emptyOutDir: true,
	},
});
