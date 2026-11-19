import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import mdx from "@mdx-js/rollup";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import rehypeMdxToc from "rehype-mdx-toc";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { defineConfig } from "vite";
import webPackage from "./package.json" with { type: "json" };
import wikiNavigation from "../wiki/navigation.json" with { type: "json" };
import site from "./site.json" with { type: "json" };
import type { GamePackSchema } from "../@game/src/game-pack/schema/GamePackSchema.ts";
import { readSiteContentFn } from "./build/site.ts";
import { SiteContentSchema } from "./src/site-home/schema/SiteContentSchema.ts";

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
const siteContent = SiteContentSchema.parse(
	readSiteContentFn({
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
					fileURLToPath(new URL("..", import.meta.url)),
				],
			},
			watch: {
				ignored: [
					"**/.out/**",
				],
			},
		},
		worker: {
			format: "es",
		},
		define: {
			__SITE_CONTENT__: JSON.stringify(siteContent),
		},
		resolve: {
			alias: {
				"~studio": fileURLToPath(new URL("../@studio/src", import.meta.url)),
				"~studio-electron": fileURLToPath(new URL("../@studio", import.meta.url)),
				"~": fileURLToPath(new URL("../@game/src", import.meta.url)),
				"~web": fileURLToPath(new URL("./src", import.meta.url)),
			},
			dedupe: Object.keys(webPackage.dependencies),
		},
		build: {
			rolldownOptions: {
				checks: {
					moduleLevelDirective: false,
				},
			},
		},
		plugins: [
			{
				enforce: "pre",
				...mdx({
					format: "md",
					exclude: "**/wiki/_internal/**",
					remarkPlugins: [
						remarkGfm,
					],
					rehypePlugins: [
						rehypeSlug,
						[
							rehypeMdxToc,
							{
								default: [],
							},
						],
					],
				}),
			},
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
				publicAssets: [
					...(command === "serve"
						? [
								{
									dir: fileURLToPath(
										new URL("./.out/build/client/pagefind", import.meta.url),
									),
									baseURL: "/pagefind",
								},
							]
						: []),
					{
						dir: generatedPublicRoot,
					},
					{
						dir: fileURLToPath(packRoot),
						baseURL: `/__packs/site/${packHash}`,
					},
				],
				output: {
					dir: output,
					publicDir: clientOutput,
				},
			}),
			tailwindcss(),
			viteReact({
				include: /\.(?:jsx?|tsx?|md)$/u,
			}),
		],
	};
});
