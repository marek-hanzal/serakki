import tailwindcss from "@tailwindcss/vite";
import ViteYaml from "@modyfi/vite-plugin-yaml";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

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
		ViteYaml(),
		tanstackStart({
			router: {
				routesDirectory: "./@routes",
				generatedRouteTree: "./_route.ts",
				tmpDir: ".out/cache/tanstack-start",
				quoteStyle: "double",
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
