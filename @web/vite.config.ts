import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { markdownHtmlPlugin } from "../@game/src/application-build/plugin/markdownHtmlPlugin.ts";
import { wikiPlugin } from "./src/application-build/plugin/wikiPlugin.ts";
import { searchForWorkspaceRoot } from "vite";
import { sourceAliases } from "../@game/vite.aliases.ts";
import webPackage from "./package.json" with { type: "json" };
import wikiNavigation from "../wiki/navigation.json" with { type: "json" };

const buildOutput = "./.out/build";
const publicRoot = fileURLToPath(new URL("./.out/site/public", import.meta.url));
const packRoot = new URL("../project/serakki-web/build/", import.meta.url);
const packHash = createHash("sha256").update(readFileSync(new URL("pack.json", packRoot))).digest("hex");
export default defineConfig(({ command }) => {
	const output = fileURLToPath(
		new URL(command === "serve" ? "./.out/dev" : buildOutput, import.meta.url),
	);
	const clientOutput = `${output}/client`;
	return {
		// Other Vite entrypoints may run alongside Start without replacing its optimized dependencies.
		appType: "mpa",
		cacheDir: fileURLToPath(new URL("./.out/cache/vite", import.meta.url)),
		base:
			command === "serve"
				? "/"
				: `${(process.env.SERAKKI_APP_ORIGIN ?? "").replace(/\/+$/u, "")}/`,
		server: {
			host: "127.0.0.1",
			port: 4173,
			strictPort: true,
			fs: {
				allow: [
					searchForWorkspaceRoot(fileURLToPath(new URL("..", import.meta.url))),
				],
			},
			watch: {
				ignored: [
					"**/.out/**",
					"**/.output/**",
				],
			},
		},
		publicDir: publicRoot,
		worker: {
			format: "es",
			plugins: () => [],
		},
		define: {
			__WEBSITE_PLAYGROUND__: readFileSync(
				new URL("./.out/site/data.json", import.meta.url),
				"utf8",
			),
		},
		resolve: {
			alias: {
				...sourceAliases,
				"~web": fileURLToPath(new URL("./src", import.meta.url)),
			},
			dedupe: Object.keys(webPackage.dependencies),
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
			wikiPlugin,
			markdownHtmlPlugin,
			tanstackStart({
				serverFns: {
					base: "/_server",
				},
				router: {
					basepath: "/",
					routesDirectory: "./@routes",
					tmpDir: ".out/cache/tanstack-start",
					quoteStyle: "double",
				},
				sitemap: {
					enabled: false,
				},
				prerender: {
					enabled: true,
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
					"/legal/license",
					"/legal/privacy",
					"/credits",
					"/timeline",
					"/changelog",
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
					{
						dir: fileURLToPath(packRoot),
						baseURL: `/__packs/site/${packHash}`,
					},
				],
				inlineDynamicImports: true,
				noExternals: true,
				serveStatic: false,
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
