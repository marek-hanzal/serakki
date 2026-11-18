import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "electron-vite";
import { nodeImageAssetsPlugin } from "./src/application-build/plugin/nodeImageAssetsPlugin.ts";
import { nodeProjectSqlAssetsPlugin } from "./src/application-build/plugin/nodeProjectSqlAssetsPlugin.ts";
import { nodeEngineAssetsPlugin } from "./src/application-build/plugin/nodeEngineAssetsPlugin.ts";

const sourceAlias = {
	"~": fileURLToPath(new URL("./src", import.meta.url)),
	"~electron": fileURLToPath(new URL("./electron", import.meta.url)),
	"~shared": fileURLToPath(new URL("./shared", import.meta.url)),
};

export default defineConfig({
	main: {
		plugins: [
			nodeEngineAssetsPlugin(),
			nodeImageAssetsPlugin(),
			nodeProjectSqlAssetsPlugin(),
		],
		resolve: {
			alias: sourceAlias,
		},
		build: {
			externalizeDeps: false,
			minify: true,
			outDir: resolve(".out/desktop/build/main"),
			rollupOptions: {
				preserveEntrySignatures: "strict",
				external: [
					"koffi",
					"fflate",
					/^@jsquash\//,
					"@resvg/resvg-wasm",
					"@sqlite.org/sqlite-wasm",
				],
				input: {
					index: resolve("electron/main/index.ts"),
					"game-engine": resolve("electron/utility/game-engine.ts"),
					"cli/serakki": resolve("src/serakki-cli/serakki.ts"),
					build: resolve("src/application-build/constant/SerakkiBuild.ts"),
				},
			},
		},
	},
	preload: {
		resolve: {
			alias: sourceAlias,
		},
		build: {
			externalizeDeps: false,
			minify: true,
			outDir: resolve(".out/desktop/build/preload"),
			rollupOptions: {
				input: resolve("electron/preload/index.ts"),
				output: {
					format: "cjs",
					entryFileNames: "index.cjs",
				},
			},
		},
	},
});
