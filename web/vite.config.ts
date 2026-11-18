import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { markdownHtmlPlugin } from "../game/src/application-build/plugin/markdownHtmlPlugin.ts";
import { wikiPlugin } from "./src/application-build/plugin/wikiPlugin.ts";
import { searchForWorkspaceRoot } from "vite";
import { sourceAliases } from "../game/vite.aliases.ts";
import webPackage from "./package.json" with { type: "json" };
import wikiNavigation from "../wiki/navigation.json" with { type: "json" };

const buildOutput = "../.out/web-build";
const routeTree = fileURLToPath(new URL("./.out/web-route.ts", import.meta.url));
const publicRoot = fileURLToPath(new URL("../.out/website-playground/public", import.meta.url));
export default defineConfig(({ command }) => {
	const output = fileURLToPath(
		new URL(command === "serve" ? "../.out/web-dev" : buildOutput, import.meta.url),
	);
	const clientOutput = `${output}/client`;
	return {
		// Other Vite entrypoints may run alongside Start without replacing its optimized dependencies.
		appType: "mpa",
		cacheDir: fileURLToPath(new URL("../.out/cache/vite-start", import.meta.url)),
		base:
			command === "serve"
				? "/"
				: `${(process.env.SERAKKI_APP_ORIGIN ?? "").replace(/\/+$/u, "")}/`,
		server: {
			host: "127.0.0.1",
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
		preview: {
			host: "127.0.0.1",
		},
		publicDir: publicRoot,
		worker: {
			format: "es",
			plugins: () => [],
		},
		define: {
			__WEBSITE_PLAYGROUND__: readFileSync(
				new URL("../.out/website-playground/data.json", import.meta.url),
				"utf8",
			),
		},
		resolve: {
			alias: {
				...sourceAliases,
				"~web": fileURLToPath(new URL("./src", import.meta.url)),
				"~web-route-tree": routeTree,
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
					generatedRouteTree: routeTree,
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
