import { createEditorRouteTreeGeneratorFn } from "./scripts/createEditorRouteTreeGeneratorFn.ts";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { viteYamlPluginFn } from "./scripts/viteYamlPluginFn.ts";

export default defineConfig({
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("./src", import.meta.url)),
			"~electron": fileURLToPath(new URL("./electron", import.meta.url)),
			"~shared": fileURLToPath(new URL("./shared", import.meta.url)),
		},
	},
	build: {
		rolldownOptions: {
			// Serakki does not use module-level directives; dependency `use client` warnings bury useful build output.
			checks: {
				moduleLevelDirective: false,
			},
		},
	},
	plugins: [
		viteYamlPluginFn(),
		tanstackStart({
			router: {
				routesDirectory: "./@routes",
				generatedRouteTree: "./_route.ts",
				tmpDir: ".out/cache/tanstack-start",
				quoteStyle: "double",
				plugins: [
					createEditorRouteTreeGeneratorFn(
						fileURLToPath(new URL("./src/editor-entry/ui/_route.ts", import.meta.url)),
					),
				],
			},
		}),
		nitro({
			preset: "node-middleware",
			serveStatic: true,
		}),
		tailwindcss(),
		viteReact(),
	],
});
