import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { HostedBrowserViteConfig } from "../../src/application-build/config/HostedBrowserViteConfig.ts";
import { registrationArtworkPlugin } from "./build/plugin/registrationArtworkPlugin.ts";
import { termsVersionPluginFn } from "../../src/application-build/plugin/termsVersionPluginFn.ts";

export default defineConfig({
	...HostedBrowserViteConfig,
	root: fileURLToPath(new URL(".", import.meta.url)),
	plugins: [
		registrationArtworkPlugin,
		termsVersionPluginFn(),
		tanstackStart({
			router: {
				routesDirectory: "./@routes",
				generatedRouteTree: "./_route.ts",
				tmpDir: "../../.out/cache/my-router",
				quoteStyle: "double",
			},
			// A distinct crawl URL prevents Start from deduplicating the shell with prerendered `/`.
			spa: {
				enabled: true,
				maskPath: "/games",
			},
			sitemap: {
				enabled: false,
			},
			prerender: {
				enabled: true,
				autoSubfolderIndex: true,
				autoStaticPathsDiscovery: false,
				crawlLinks: false,
				failOnError: true,
			},
			pages: [
				"/",
				"/games/",
				"/catalog/",
				"/login/",
				"/register/",
			].map((path) => ({
				path,
			})),
		}),
		...(HostedBrowserViteConfig.plugins ?? []),
	],
});
