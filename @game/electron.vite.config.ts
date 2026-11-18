import { resolve } from "node:path";
import { sourceAliases } from "./vite.aliases.ts";
import { defineConfig } from "electron-vite";
import { nodeImageAssetsPlugin } from "./src/application-build/plugin/nodeImageAssetsPlugin.ts";
import { nodeProjectSqlAssetsPlugin } from "./src/application-build/plugin/nodeProjectSqlAssetsPlugin.ts";

export default defineConfig({
	main: {
		plugins: [
			nodeImageAssetsPlugin(),
			nodeProjectSqlAssetsPlugin(),
		],
		resolve: {
			alias: sourceAliases,
		},
		build: {
			license: { fileName: "licenses/THIRD-PARTY-NOTICES.txt" },
			externalizeDeps: false,
			minify: true,
			outDir: resolve(".out/desktop/build/main"),
			rollupOptions: {
				preserveEntrySignatures: "strict",
				external: [
					"fflate",
					/^@jsquash\//,
					"@resvg/resvg-wasm",
					"@sqlite.org/sqlite-wasm",
				],
				input: {
					index: resolve("main/index.ts"),
					"game-engine": resolve("utility/game-engine.ts"),
					build: resolve("src/application-build/constant/SerakkiBuild.ts"),
				},
			},
		},
	},
	preload: {
		resolve: {
			alias: sourceAliases,
		},
		build: {
			license: { fileName: "licenses/THIRD-PARTY-NOTICES.txt" },
			externalizeDeps: false,
			minify: true,
			outDir: resolve(".out/desktop/build/preload"),
			rollupOptions: {
				input: resolve("preload/index.ts"),
				output: {
					format: "cjs",
					entryFileNames: "index.cjs",
				},
			},
		},
	},
});
