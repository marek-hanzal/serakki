import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { markdownHtmlPlugin } from "./src/application-build/plugin/markdownHtmlPlugin.ts";
import { sourceAliases } from "./vite.aliases.ts";

const publicDir = fileURLToPath(new URL("./.out/desktop/public", import.meta.url));
const output = fileURLToPath(new URL("./.out/desktop/start", import.meta.url));
const routeTree = fileURLToPath(new URL("./.out/desktop-route.ts", import.meta.url));
const clientOutput = `${output}/public`;

export default defineConfig({
	appType: "custom",
	cacheDir: ".out/cache/vite",
	publicDir,
	server: {
		host: "127.0.0.1",
		watch: {
			ignored: [
				"**/.out/**",
			],
		},
	},
	resolve: {
		alias: {
			...sourceAliases,
			"~game-route-tree": routeTree,
		},
	},
	worker: {
		format: "es",
		plugins: () => [],
	},
	build: {
		outDir: clientOutput,
		license: { fileName: "licenses/THIRD-PARTY-NOTICES.txt" },
		rolldownOptions: {
			checks: {
				moduleLevelDirective: false,
			},
		},
	},
	environments: {
		client: {
			build: {
				outDir: clientOutput,
			},
		},
	},
	plugins: [
		markdownHtmlPlugin,
		tanstackStart({
			serverFns: {
				base: "/_server",
			},
			router: {
				routesDirectory: "./@routes",
				generatedRouteTree: routeTree,
				tmpDir: ".out/cache/tanstack-start",
				quoteStyle: "double",
			},
			spa: {
				enabled: true,
				maskPath: "/app-shell",
			},
		}),
		nitro({
			preset: "standard",
			node: true,
			minify: true,
			publicAssets: [
				{
					dir: publicDir,
				},
			],
			inlineDynamicImports: true,
			noExternals: true,
			serveStatic: true,
			output: {
				dir: output,
				serverDir: `${output}/server`,
				publicDir: clientOutput,
			},
		}),
		tailwindcss(),
		viteReact(),
	],
});
