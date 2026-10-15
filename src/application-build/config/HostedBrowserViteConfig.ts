import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteYamlPluginFn } from "../plugin/viteYamlPluginFn.ts";

/** Hosted application documents share the canonical browser transforms and source aliases. */
export const HostedBrowserViteConfig = defineConfig({
	publicDir: false,
	// Editor media redirects cross two origins; their final request may carry Origin: null.
	// Local immutable files follow the same public CORS policy as the Game CDN.
	preview: {
		cors: true,
	},
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("../../", import.meta.url)),
			"~electron": fileURLToPath(new URL("../../../electron", import.meta.url)),
			"~shared": fileURLToPath(new URL("../../../shared", import.meta.url)),
		},
	},
	plugins: [
		viteYamlPluginFn(),
		tailwindcss(),
		viteReact(),
	],
	environments: {
		client: {
			build: {
				rolldownOptions: {
					preserveEntrySignatures: "allow-extension",
					output: {
						strictExecutionOrder: true,
						codeSplitting: {
							groups: [
								{
									name: "pixi",
									// Otherwise shared interop helpers can make auth bootstrap preload renderer modules.
									test: /node_modules[\\/]pixi\.js[\\/]/,
									includeDependenciesRecursively: false,
								},
							],
						},
					},
				},
			},
		},
	},
	build: {
		outDir: process.env.SERAKKI_WEB_OUTPUT,
		emptyOutDir: true,
		rolldownOptions: {
			checks: {
				moduleLevelDirective: false,
			},
		},
	},
});
