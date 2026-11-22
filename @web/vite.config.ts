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
import type { z } from "zod";
import type { GamePackSchema } from "../@game/src/game-pack/schema/GamePackSchema.ts";
import { readSiteContentFn } from "./build/site.ts";
import { SiteContentSchema } from "./src/site-home/schema/SiteContentSchema.ts";

// The public origin this build describes itself with; deployment derives it from infra/workspace.json.
const siteOrigin = (process.env.SERAKKI_APP_ORIGIN ?? "http://127.0.0.1:4173").replace(/\/+$/u, "");
const buildOutput = fileURLToPath(new URL("./.out/build", import.meta.url));
const buildClientOutput = `${buildOutput}/client`;
const generatedPublicRoot = fileURLToPath(new URL("./.out/site/public", import.meta.url));
const packRoot = new URL("../project/serakki-web/build/", import.meta.url);
const packSource = readFileSync(new URL("pack.json", packRoot));
// The CLI validates this exact build output with GamePackSchema before writing it.
const pack: z.infer<typeof GamePackSchema> = JSON.parse(packSource.toString("utf8"));
const packHash = createHash("sha256").update(packSource).digest("hex");
const packBasePath = `/__packs/site/${packHash}`;
const packUrl = new URL(`${packBasePath}/pack.json`, siteOrigin).href;
const siteContent = SiteContentSchema.parse(
	readSiteContentFn({
		pack,
		packUrl,
		bindings: site,
	}),
);

const wikiPaths = wikiNavigation
	.flatMap(({ groups }) => groups.flatMap(({ pages }) => pages))
	.filter(({ slug }) => slug !== "index")
	.map(({ slug }) => `/wiki/${slug}`);

export default defineConfig(({ command }) => {
	const isDev = command === "serve";
	const output = isDev ? fileURLToPath(new URL("./.out/dev", import.meta.url)) : buildOutput;
	const clientOutput = `${output}/client`;
	const publicAssets = [
		{
			dir: generatedPublicRoot,
		},
		{
			dir: fileURLToPath(packRoot),
			baseURL: packBasePath,
		},
	];
	if (isDev) {
		publicAssets.unshift({
			dir: `${buildClientOutput}/pagefind`,
			baseURL: "/pagefind",
		});
	}

	return {
		cacheDir: fileURLToPath(new URL("./.out/cache/vite", import.meta.url)),
		// Only a build for an explicit origin pins asset URLs to it; local builds stay root-relative.
		base: isDev || process.env.SERAKKI_APP_ORIGIN === undefined ? "/" : `${siteOrigin}/`,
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
			"import.meta.env.SITE_ORIGIN": JSON.stringify(siteOrigin),
		},
		resolve: {
			alias: {
				"~studio": fileURLToPath(new URL("../@studio/src", import.meta.url)),
				"~": fileURLToPath(new URL("../@game/src", import.meta.url)),
				"~web": fileURLToPath(new URL("./src", import.meta.url)),
			},
			// Game and Studio source resolve packages from their own installations. Web's runtime
			// dependencies are exactly the packages shared across Web, Game and Studio source.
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
				router: {
					basepath: "/",
					routesDirectory: "./@routes",
					tmpDir: ".out/cache/tanstack-start",
					quoteStyle: "double",
				},
				// The sitemap lists every prerendered page except the embedded demo documents, which set noindex.
				sitemap: {
					enabled: true,
					host: siteOrigin,
				},
				prerender: {
					enabled: true,
					autoStaticPathsDiscovery: false,
					crawlLinks: false,
				},
				pages: [
					{
						path: "/",
						sitemap: {
							images: [
								{
									loc: `${siteOrigin}/media/serakki-social.png`,
								},
							],
						},
					},
					...[
						"/wiki",
						...wikiPaths,
						"/timeline",
						"/changelog",
						"/credits",
						"/legal/license",
						"/legal/privacy",
					].map((path) => ({
						path,
					})),
					...[
						"/board-demo",
						"/studio-demo",
						"/production-demo",
					].map((path) => ({
						path,
						sitemap: {
							exclude: true,
						},
					})),
				],
			}),
			{
				name: "serakki-robots",
				apply: "build",
				applyToEnvironment: (environment) => environment.name === "client",
				generateBundle() {
					this.emitFile({
						type: "asset",
						fileName: "robots.txt",
						source: `User-agent: *\nAllow: /\n\nSitemap: ${siteOrigin}/sitemap.xml\n`,
					});
				},
			},
			nitro({
				preset: "standard",
				publicAssets,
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
