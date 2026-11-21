import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { sourceAliases } from "./vite.aliases.ts";

const publicDir = fileURLToPath(new URL("./.out/desktop/public", import.meta.url));
const output = fileURLToPath(new URL("./.out/desktop/start", import.meta.url));

export default defineConfig({
	cacheDir: ".out/cache/vite",
	server: {
		fs: {
			allow: [
				fileURLToPath(new URL("..", import.meta.url)),
			],
		},
		host: "127.0.0.1",
		watch: {
			ignored: [
				"**/.out/**",
			],
		},
	},
	resolve: {
		alias: sourceAliases,
		dedupe: [
			"react",
			"react-dom",
			"effect",
			"@effect/atom-react",
			"@tanstack/react-router",
			"@tanstack/react-start",
			"@tanstack/router-core",
			"zod",
		],
	},
	worker: {
		format: "es",
	},
	build: {
		license: {
			fileName: "licenses/THIRD-PARTY-NOTICES.txt",
		},
		rolldownOptions: {
			checks: {
				moduleLevelDirective: false,
			},
		},
	},
	plugins: [
		tanstackStart({
			serverFns: {
				base: "/_server",
			},
			router: {
				routesDirectory: "./@routes",
				tmpDir: ".out/cache/tanstack-start",
				quoteStyle: "double",
			},
			spa: {
				maskPath: "/app-shell",
			},
		}),
		nitro({
			preset: "standard",
			publicAssets: [
				{
					dir: publicDir,
				},
			],
			// Electron imports this Fetch entry without a separate server dependency install.
			noExternals: true,
			serveStatic: true,
			output: {
				dir: output,
			},
		}),
		tailwindcss(),
		viteReact(),
	],
});
