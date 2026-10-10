import { createEditorRouteTreeGeneratorFn } from "./src/application-build/plugin/createEditorRouteTreeGeneratorFn.ts";
import { SerakkiBuildEnvironmentSchema } from "./src/application-build/schema/SerakkiBuildEnvironmentSchema.ts";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "electron-vite";
import { viteYamlPluginFn } from "./src/application-build/plugin/viteYamlPluginFn.ts";
import { RendererDevelopmentServer } from "./electron/security/RendererDevelopmentUrl";
import { SerapackReleaseChannelInputSchema } from "./src/serapack-artifact/schema/SerapackReleaseChannelInputSchema.ts";
import { Effect } from "effect";
import { readVisualResourcePolicyFingerprintFx } from "./src/game-config-resource/fx/readVisualResourcePolicyFingerprintFx";

const sourceAlias = {
	"~": fileURLToPath(new URL("./src", import.meta.url)),
	"~electron": fileURLToPath(new URL("./electron", import.meta.url)),
	"~shared": fileURLToPath(new URL("./shared", import.meta.url)),
};
const releaseChannel = SerapackReleaseChannelInputSchema.parse({
	issuer: process.env.SERAKKI_RELEASE_ISSUER,
	workflow: process.env.SERAKKI_RELEASE_IDENTITY,
});
if (process.env.SERAKKI_RELEASE_SIGN === "1" && releaseChannel === null)
	throw new Error("Release signing requires a configured release channel.");

const serakkiBuild = SerakkiBuildEnvironmentSchema.parse({
	SERAKKI_MODE: process.env.SERAKKI_MODE,
});
const visualCachePolicy = await Effect.runPromise(
	readVisualResourcePolicyFingerprintFx(resolve("src/game-config-resource")),
);

export default defineConfig({
	main: {
		define: {
			__SERAKKI_BUILD__: JSON.stringify(serakkiBuild),
			__SERAKKI_RELEASE_CHANNEL__: JSON.stringify(releaseChannel),
			__SERAKKI_VISUAL_CACHE_POLICY__: JSON.stringify(visualCachePolicy),
		},
		resolve: {
			alias: sourceAlias,
		},
		build: {
			externalizeDeps: false,
			minify: true,
			outDir: resolve(".out/desktop/build/main"),
			rollupOptions: {
				external: [
					/^@ngrok\/ngrok(?:$|-)/,
					"fflate",
					"sharp",
				],
				input: {
					index: resolve("electron/main/index.ts"),
					"cli/serakki": resolve("src/serakki-cli/serakki.ts"),
				},
			},
		},
	},
	preload: {
		resolve: {
			alias: sourceAlias,
		},
		build: {
			externalizeDeps: false,
			minify: true,
			outDir: resolve(".out/desktop/build/preload"),
			rollupOptions: {
				input: resolve("electron/preload/index.ts"),
				output: {
					format: "cjs",
					entryFileNames: "index.cjs",
				},
			},
		},
	},
	renderer: {
		define: {
			__SERAKKI_BUILD__: JSON.stringify(serakkiBuild),
			__SERAKKI_RELEASE_CHANNEL__: JSON.stringify(releaseChannel),
		},
		root: ".",
		publicDir: "public",
		base: process.env.VITE_BASE ?? "/",
		clearScreen: false,
		server: {
			host: RendererDevelopmentServer.hostname,
			port: RendererDevelopmentServer.port,
			strictPort: true,
		},
		resolve: {
			alias: sourceAlias,
		},
		plugins: [
			viteYamlPluginFn(),
			tanstackRouter({
				target: "react",
				routesDirectory: "./src/@routes",
				generatedRouteTree: "./src/_route.ts",
				tmpDir: ".out/cache/tanstack",
				autoCodeSplitting: false,
				quoteStyle: "double",
				plugins: [
					createEditorRouteTreeGeneratorFn(
						fileURLToPath(new URL("./src/editor-entry/ui/_route.ts", import.meta.url)),
					),
				],
			}),
			tailwindcss(),
			viteReact(),
		],
		build: {
			outDir: resolve(".out/desktop/build/renderer"),
			target: "esnext",
			rollupOptions: {
				// Serakki does not use module-level directives; dependency `use client` warnings bury useful build output.
				checks: {
					moduleLevelDirective: false,
				},
				input: resolve("electron-renderer.html"),
			},
		},
		worker: {
			format: "es",
		},
	},
});
