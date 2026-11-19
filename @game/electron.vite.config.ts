import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import { SerakkiViteBuildSchema } from "./SerakkiViteBuildSchema.ts";
import { sourceAliases } from "./vite.aliases.ts";

export default defineConfig(({ mode }) => ({
	main: {
		define: SerakkiViteBuildSchema.parse(mode),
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
				],
				input: {
					index: resolve("main/index.ts"),
					"game-engine": resolve("utility/game-engine.ts"),
					build: resolve("src/application-build/constant/SerakkiBuild.ts"),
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
