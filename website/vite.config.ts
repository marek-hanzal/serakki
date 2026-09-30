import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("../src", import.meta.url)),
			"~shared": fileURLToPath(new URL("../shared", import.meta.url)),
		},
	},
	build: {
		outDir: fileURLToPath(new URL("../.out/website", import.meta.url)),
		emptyOutDir: true,
	},
	plugins: [
		tanstackStart({
			router: {
				routesDirectory: "./@routes",
				generatedRouteTree: "./_route.ts",
				tmpDir: "../.out/cache/website-router",
				quoteStyle: "double",
			},
			spa: {
				enabled: false,
			},
			sitemap: {
				// This Start version emits an incorrect sitemap XML namespace. Serve the native file.
				enabled: false,
			},
			prerender: {
				enabled: true,
				autoSubfolderIndex: true,
				autoStaticPathsDiscovery: false,
				crawlLinks: false,
				failOnError: true,
			},
			// Enumerate canonical document URLs; discovery would also publish slashless aliases.
			pages: [
				"/",
				"/game/",
				"/editor/",
				"/agents/",
				"/download/",
			].map((path) => ({
				path,
			})),
		}),
		tailwindcss(),
		viteReact(),
	],
});
