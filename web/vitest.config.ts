import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { markdownHtmlPlugin } from "../game/src/application-build/plugin/markdownHtmlPlugin.ts";
import { sourceAliases } from "../game/vite.aliases.ts";
import { wikiPlugin } from "./src/application-build/plugin/wikiPlugin.ts";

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
		markdownHtmlPlugin,
		wikiPlugin,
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
			...sharedPackages,
			...sourceAliases,
			"~web": fileURLToPath(new URL("./src", import.meta.url)),
			"~web-route-tree": fileURLToPath(new URL("./src/_route.ts", import.meta.url)),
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
			"../game/test/setup.ts",
		],
		testTimeout: 10_000,
		restoreMocks: true,
		unstubEnvs: true,
		unstubGlobals: true,
	},
});
