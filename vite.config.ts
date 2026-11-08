import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { Effect } from "effect";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { registrationArtworkPlugin } from "./src/application-build/plugin/registrationArtworkPlugin.ts";
import { compileAccountMailTemplatesFx } from "./src/authentication-mail-build/fx/compileAccountMailTemplatesFx.ts";
import { markdownHtmlPlugin } from "./src/application-build/plugin/markdownHtmlPlugin.ts";
import { wikiPlugin } from "./src/application-build/plugin/wikiPlugin.ts";
import { rustShadowPlugin } from "./src/application-build/plugin/rustShadowPlugin.ts";
import wikiNavigation from "./wiki/navigation.json" with { type: "json" };

const cloud = process.env.SERAKKI_HOST === "cloud";
const buildOutput = cloud ? "./.out/web-build" : "./.output";
const publicRoot = fileURLToPath(new URL("./.out/website-playground/public", import.meta.url));
const accountMailTemplates = await Effect.runPromise(compileAccountMailTemplatesFx());
export default defineConfig(({ command }) => {
	const output = fileURLToPath(
		new URL(command === "serve" ? "./.out/web-dev" : buildOutput, import.meta.url),
	);
	const clientOutput = `${output}/${cloud ? "client" : "public"}`;
	return {
		// Other Vite entrypoints may run alongside Start without replacing its optimized dependencies.
		cacheDir: fileURLToPath(new URL("./.out/cache/vite-start", import.meta.url)),
		base:
			command === "serve"
				? "/"
				: `${(process.env.SERAKKI_ASSET_ORIGIN ?? "").replace(/\/+$/u, "")}/`,
		server: {
			host: "127.0.0.1",
			watch: {
				ignored: [
					"**/.out/**",
					"**/.output/**",
				],
			},
		},
		preview: {
			host: "127.0.0.1",
		},
		publicDir: publicRoot,
		worker: {
			format: "es",
			plugins: () => [
				rustShadowPlugin(),
			],
		},
		define: {
			"import.meta.env.VITE_SERAKKI_APP_ORIGIN": JSON.stringify(
				process.env.SERAKKI_APP_ORIGIN ?? "https://serakki.dev",
			),
			__SERAKKI_MAIL_TEMPLATES__: JSON.stringify(accountMailTemplates),
			__WEBSITE_PLAYGROUND__: readFileSync(
				new URL("./.out/website-playground/data.json", import.meta.url),
				"utf8",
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
			rustShadowPlugin(),
			wikiPlugin,
			markdownHtmlPlugin,
			registrationArtworkPlugin,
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
					maskPath: "/app-shell",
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
					"/wiki",
					...wikiNavigation.flatMap((category) =>
						category.groups.flatMap((group) =>
							group.pages
								.filter(({ slug }) => slug !== "index")
								.map(({ slug }) => `/wiki/${slug}`),
						),
					),
					"/",
					"/login",
					"/register",
					"/legal/license",
					"/legal/terms",
					"/legal/privacy",
					// @PLAYTEST Review prerendering together with the phase route and archived legal documents.
					"/legal/playtest",
					"/credits",
					"/timeline",
					"/changelog",
					"/login/check-email",
					"/login/unavailable",
					"/register/check-email",
					"/register/exists",
					"/register/unknown",
					"/register/unavailable",
					"/register/overcrowded",
					"/register/setup-failed",
					"/board-demo",
					"/studio-demo",
					"/production-demo",
				].map((path) => ({
					path,
				})),
			}),
			nitro({
				preset: "standard",
				node: true,
				minify: true,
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
	};
});
