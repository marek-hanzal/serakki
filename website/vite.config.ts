import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { viteYamlPluginFn } from "../src/application-build/plugin/viteYamlPluginFn";
import { legalMarkdownPluginFn } from "./build/plugin/legalMarkdownPluginFn";

// Start owns public documents; this separate client entry must bypass its unknown-route handler in dev.
const editorDemoDocumentPlugin: Plugin = {
	name: "serakki:editor-demo-document",
	enforce: "pre",
	configureServer(server) {
		server.middlewares.use(async (request, response, nextFn) => {
			const pathname = request.url?.split("?")[0];
			if (
				pathname !== "/editor-demo/" &&
				pathname !== "/editor-demo" &&
				pathname !== "/editor-demo/index.html"
			) {
				nextFn();
				return;
			}
			try {
				const source = await readFile(
					new URL("./editor-demo/index.html", import.meta.url),
					"utf8",
				);
				const html = await server.transformIndexHtml("/editor-demo/index.html", source);
				response.statusCode = 200;
				response.setHeader("Content-Type", "text/html; charset=utf-8");
				response.end(html);
			} catch (cause) {
				nextFn(cause);
			}
		});
	},
};

export default defineConfig({
	define: {
		__WEBSITE_PLAYGROUND__: readFileSync(
			new URL("../.out/website-playground/data.json", import.meta.url),
			"utf8",
		),
	},
	publicDir: fileURLToPath(new URL("../.out/website-playground/public", import.meta.url)),
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("../src", import.meta.url)),
			"~electron": fileURLToPath(new URL("../electron", import.meta.url)),
			"~shared": fileURLToPath(new URL("../shared", import.meta.url)),
		},
	},
	build: {
		outDir: fileURLToPath(new URL("../.out/website", import.meta.url)),
		emptyOutDir: true,
	},
	plugins: [
		editorDemoDocumentPlugin,
		legalMarkdownPluginFn(),
		viteYamlPluginFn(),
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
				"/license/",
				"/privacy/",
			].map((path) => ({
				path,
			})),
		}),
		tailwindcss(),
		viteReact(),
	],
});
