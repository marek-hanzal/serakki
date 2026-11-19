import { resolve } from "node:path";
import { sourceAliases } from "./vite.aliases.ts";
import { defineConfig } from "electron-vite";
import { SerakkiBuildSchema } from "./src/application-build/schema/SerakkiBuildSchema.ts";

export default defineConfig(({ mode }) => ({
	main: {
		define: {
			__SERAKKI_BUILD__: JSON.stringify({
				mode: SerakkiBuildSchema.shape.mode.parse(
					mode === "production" || mode === "development" ? "game" : mode,
				),
			} satisfies SerakkiBuildSchema.Type),
		},
		resolve: {
			alias: sourceAliases,
		},
		build: {
			license: {
				fileName: "licenses/THIRD-PARTY-NOTICES.txt",
			},
			externalizeDeps: false,
			minify: true,
			outDir: resolve(".out/desktop/build/main"),
			rolldownOptions: {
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
					"imageProcessing.worker": resolve(
						"src/image-processing/worker/imageProcessing.node.worker.ts",
					),
					"projectSql.worker": resolve(
						"src/project-sql/worker/projectSql.node.worker.ts",
					),
				},
				output: {
					entryFileNames: "[name].mjs",
					chunkFileNames: "[name]-[hash].mjs",
				},
			},
		},
	},
	preload: {
		resolve: {
			alias: sourceAliases,
		},
		build: {
			license: {
				fileName: "licenses/THIRD-PARTY-NOTICES.txt",
			},
			externalizeDeps: false,
			minify: true,
			outDir: resolve(".out/desktop/build/preload"),
			rolldownOptions: {
				input: resolve("preload/index.ts"),
				output: {
					format: "cjs",
					entryFileNames: "index.cjs",
				},
			},
		},
	},
}));
