import { createEditorRouteTreeGeneratorFn } from "./src/application-build/plugin/createEditorRouteTreeGeneratorFn.ts";
import { SerapackReleaseChannelInputSchema } from "./src/serapack-artifact/schema/SerapackReleaseChannelInputSchema";
import { SerakkiBuildEnvironmentSchema } from "./src/application-build/schema/SerakkiBuildEnvironmentSchema.ts";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { viteYamlPluginFn } from "./src/application-build/plugin/viteYamlPluginFn.ts";

const serakkiBuild = SerakkiBuildEnvironmentSchema.parse({
	SERAKKI_MODE: process.env.SERAKKI_MODE,
	SERAKKI_GAME: process.env.SERAKKI_GAME,
});
const releaseChannel = SerapackReleaseChannelInputSchema.parse({
	issuer: process.env.SERAKKI_RELEASE_ISSUER,
	workflow: process.env.SERAKKI_RELEASE_IDENTITY,
});
if (process.env.SERAKKI_RELEASE_SIGN === "1" && releaseChannel === null)
	throw new Error("Release signing requires a configured release channel.");

export default defineConfig({
	define: {
		__SERAKKI_BUILD__: JSON.stringify(serakkiBuild),
		__SERAKKI_RELEASE_CHANNEL__: JSON.stringify(releaseChannel),
	},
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
