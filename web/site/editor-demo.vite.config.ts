import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { viteYamlPluginFn } from "../../src/application-build/plugin/viteYamlPluginFn.ts";

/** The iframe is a client application document, with its own Router registration and CSS entry. */
export default defineConfig({
	define: {
		__WEBSITE_PLAYGROUND__: readFileSync(
			new URL("../../.out/website-playground/data.json", import.meta.url),
			"utf8",
		),
	},
	root: fileURLToPath(new URL(".", import.meta.url)),
	publicDir: false,
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("../../src", import.meta.url)),
			"~electron": fileURLToPath(new URL("../../electron", import.meta.url)),
			"~shared": fileURLToPath(new URL("../../shared", import.meta.url)),
		},
	},
	build: {
		outDir: fileURLToPath(new URL("../../.out/website/client", import.meta.url)),
		emptyOutDir: false,
		rolldownOptions: {
			input: [
				fileURLToPath(new URL("./editor-demo/index.html", import.meta.url)),
				fileURLToPath(new URL("./board-demo/index.html", import.meta.url)),
			],
		},
	},
	plugins: [
		viteYamlPluginFn(),
		tailwindcss(),
		viteReact(),
	],
});
