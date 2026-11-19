import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { sourceAliases } from "./vite.aliases.ts";
import { SerakkiBuildSchema } from "./src/application-build/schema/SerakkiBuildSchema.ts";

const publicDir = fileURLToPath(new URL("./.out/desktop/public", import.meta.url));
const output = fileURLToPath(new URL("./.out/desktop/start", import.meta.url));

export default defineConfig(({ mode }) => ({
	cacheDir: ".out/cache/vite",
	define: {
		__SERAKKI_BUILD__: JSON.stringify({
			mode: SerakkiBuildSchema.shape.mode.parse(
				mode === "production" || mode === "development" ? "game" : mode,
			),
		} satisfies SerakkiBuildSchema.Type),
	},
	server: {
		host: "127.0.0.1",
		watch: {
			ignored: [
				"**/.out/**",
			],
		},
	},
	resolve: {
		alias: sourceAliases,
	},
	worker: {
		format: "es",
	},
	build: {
		license: { fileName: "licenses/THIRD-PARTY-NOTICES.txt" },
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
				enabled: true,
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
}));
