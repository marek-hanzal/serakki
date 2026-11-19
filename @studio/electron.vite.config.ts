import { resolve } from "node:path";
import { sourceAliases } from "./vite.aliases.ts";
import { defineConfig } from "electron-vite";

export default defineConfig({
	main: {
		resolve: {
			alias: sourceAliases,
			dedupe: [
				"effect",
				"@effect/platform-node",
				"ts-pattern",
				"zod",
			],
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
					"@sqlite.org/sqlite-wasm",
				],
				input: {
					index: resolve("main/index.ts"),
					"game-engine": resolve("utility/game-engine.ts"),
					"imageProcessing.worker": resolve(
						"src/image-processing/worker/image.worker.ts",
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
			dedupe: [
				"effect",
				"@effect/platform-node",
				"ts-pattern",
				"zod",
			],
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
});
