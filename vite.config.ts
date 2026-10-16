import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { SerakkiBuildEnvironmentSchema } from "./src/application-build/schema/SerakkiBuildEnvironmentSchema.ts";
import { viteYamlPluginFn } from "./src/application-build/plugin/viteYamlPluginFn.ts";
import { termsVersionPluginFn } from "./src/application-build/plugin/termsVersionPluginFn.ts";
import { registrationArtworkPlugin } from "./src/application-build/plugin/registrationArtworkPlugin.ts";
import { legalMarkdownPlugin } from "./src/site-build/plugin/legalMarkdownPlugin.ts";

const cloud = process.env.SERAKKI_HOST === "cloud";
const environment = process.env.SERAKKI_WEB_ENVIRONMENT ?? "local";
const output = fileURLToPath(
	new URL(cloud ? `./.out/web-build/${environment}` : "./.output", import.meta.url),
);
const clientOutput = `${output}/${cloud ? "client" : "public"}`;
const publicRoot = fileURLToPath(new URL("./.out/website-playground/public", import.meta.url));
const publication = process.env.SERAKKI_WEB_PUBLICATION
	? readFileSync(process.env.SERAKKI_WEB_PUBLICATION, "utf8")
	: JSON.stringify({
			games: [],
		});

export default defineConfig({
	base: `${(process.env.SERAKKI_ASSET_ORIGIN ?? "").replace(/\/+$/u, "")}/`,
	preview: {
		host: "127.0.0.1",
	},
	publicDir: publicRoot,
	define: {
		__SERAKKI_BUILD__: JSON.stringify(
			SerakkiBuildEnvironmentSchema.parse({
				SERAKKI_MODE: process.env.SERAKKI_MODE,
			}),
		),
		__WEBSITE_PLAYGROUND__: readFileSync(
			new URL("./.out/website-playground/data.json", import.meta.url),
			"utf8",
		),
		__SERAKKI_PUBLICATION_JSON__: JSON.stringify(publication),
		__SERAKKI_PUBLICATION_HASH__: JSON.stringify(
			createHash("sha256").update(publication).digest("hex"),
		),
	},
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("./src", import.meta.url)),
			"~electron": fileURLToPath(new URL("./electron", import.meta.url)),
			"~shared": fileURLToPath(new URL("./shared", import.meta.url)),
		},
	},
	build: {
		outDir: clientOutput,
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
		viteYamlPluginFn(),
		legalMarkdownPlugin,
		registrationArtworkPlugin,
		termsVersionPluginFn(),
		tanstackStart({
			serverFns: {
				base: "/_server",
			},
			router: {
				basepath: "/",
				routesDirectory: "./@routes",
				generatedRouteTree: "./_route.ts",
				tmpDir: ".out/cache/tanstack-start",
				quoteStyle: "double",
			},
			spa: {
				enabled: true,
				maskPath: "/my/dashboard",
			},
			sitemap: {
				enabled: false,
			},
			prerender: {
				enabled: cloud,
				autoSubfolderIndex: true,
				autoStaticPathsDiscovery: false,
				crawlLinks: false,
				failOnError: true,
			},
			pages: [
				"/",
				"/legal/license",
				"/legal/terms",
				"/legal/privacy",
				"/login",
				"/register",
				"/board-demo",
				"/editor-demo",
				"/production-demo",
			].map((path) => ({
				path,
			})),
		}),
		nitro({
			preset: "standard",
			node: true,
			publicAssets: [
				{
					dir: publicRoot,
				},
			],
			inlineDynamicImports: true,
			noExternals: true,
			serveStatic: !cloud,
			output: {
				dir: output,
				serverDir: `${output}/server`,
				publicDir: clientOutput,
			},
			rollupConfig: {
				output: {
					entryFileNames: "index.mjs",
				},
			},
		}),
		tailwindcss(),
		viteReact(),
	],
});
