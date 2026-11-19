import { fileURLToPath } from "node:url";
import mdx from "@mdx-js/rollup";
import rehypeMdxToc from "rehype-mdx-toc";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { defineConfig } from "vitest/config";

// Vitest's Node loader may externalize dependencies relative to imported Game source.
// Bind these shared modules to one installation, including mock and JSX entrypoints.
const sharedPackages = Object.fromEntries(
	[
		"react/jsx-dev-runtime",
		"react/jsx-runtime",
		"react-dom/client",
		"@tanstack/react-start/client",
		"react",
		"react-dom",
		"@effect/atom-react",
		"@tanstack/react-router",
		"@tanstack/react-start",
		"lucide-react",
	].map((name) => [
		name,
		fileURLToPath(import.meta.resolve(name)),
	]),
);

export default defineConfig({
	plugins: [
		mdx({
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
	],
	server: {
		fs: {
			allow: [
				fileURLToPath(new URL("..", import.meta.url)),
			],
		},
	},
	resolve: {
		alias: {
			"~studio": fileURLToPath(new URL("../@studio/src", import.meta.url)),
			"~studio-electron": fileURLToPath(new URL("../@studio", import.meta.url)),
			...sharedPackages,
			"~": fileURLToPath(new URL("../@game/src", import.meta.url)),
			"~web": fileURLToPath(new URL("./src", import.meta.url)),
			"~test": fileURLToPath(new URL("./test", import.meta.url)),
		},
		dedupe: [
			"react",
			"react-dom",
			"effect",
			"@effect/atom-react",
			"@tanstack/react-router",
			"vitest",
		],
	},
	test: {
		include: [
			"test/**/*.test.{ts,tsx}",
		],
		environment: "node",
		setupFiles: [
			"./test/setup.ts",
		],
		testTimeout: 10_000,
		restoreMocks: true,
		unstubEnvs: true,
		unstubGlobals: true,
	},
});
