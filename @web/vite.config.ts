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
import site from "./site.json" with { type: "json" };
import type { GamePackSchema } from "../@game/src/game-pack/schema/GamePackSchema.ts";
import { readWebsitePlaygroundFn } from "./src/site-playground/fn/readWebsitePlaygroundFn.ts";
import { WebsitePlaygroundSchema } from "./src/site-playground/schema/WebsitePlaygroundSchema.ts";

const buildOutput = "./.out/build";
const generatedPublicRoot = fileURLToPath(new URL("./.out/site/public", import.meta.url));
const packRoot = new URL("../project/serakki-web/build/", import.meta.url);
const packSource = readFileSync(new URL("pack.json", packRoot));
// The CLI validates this exact build output with GamePackSchema before writing it.
const pack: GamePackSchema.Type = JSON.parse(packSource.toString("utf8"));
const packHash = createHash("sha256").update(packSource).digest("hex");
const packUrl = new URL(
	`/__packs/site/${packHash}/pack.json`,
	process.env.SERAKKI_APP_ORIGIN ?? "http://127.0.0.1:4173",
).href;
const playground = WebsitePlaygroundSchema.parse(
	readWebsitePlaygroundFn({
		pack,
		packUrl,
		packHash,
		bindings: site,
	}),
);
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
		worker: {
			format: "es",
			plugins: () => [],
		},
		define: {
			__WEBSITE_PLAYGROUND__: JSON.stringify(playground),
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
						dir: generatedPublicRoot,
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
