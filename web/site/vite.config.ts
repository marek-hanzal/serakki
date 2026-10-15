import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { viteYamlPluginFn } from "../../src/application-build/plugin/viteYamlPluginFn.ts";
import { legalMarkdownPlugin } from "./build/plugin/legalMarkdownPlugin.ts";

export default defineConfig({
	// Prerender must dial the same loopback family that its temporary server binds in Linux containers.
	preview: {
		host: "127.0.0.1",
	},
	define: {
		__WEBSITE_PLAYGROUND__: readFileSync(
			new URL("../../.out/website-playground/data.json", import.meta.url),
			"utf8",
		),
	},
	publicDir: fileURLToPath(new URL("../../.out/website-playground/public", import.meta.url)),
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("../../src", import.meta.url)),
			"~electron": fileURLToPath(new URL("../../electron", import.meta.url)),
			"~shared": fileURLToPath(new URL("../../shared", import.meta.url)),
		},
	},
	build: {
		outDir: fileURLToPath(new URL("../../.out/website", import.meta.url)),
		emptyOutDir: true,
	},
	plugins: [
		legalMarkdownPlugin,
		viteYamlPluginFn(),
		tanstackStart({
			router: {
				routesDirectory: "./@routes",
				generatedRouteTree: "./_route.ts",
				tmpDir: "../../.out/cache/website-router",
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
				"/license/",
				"/terms/",
				"/privacy/",
			].map((path) => ({
				path,
			})),
		}),
		tailwindcss(),
		viteReact(),
	],
});
