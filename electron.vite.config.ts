import { SerakkiBuildEnvironmentSchema } from "./src/application-build/schema/SerakkiBuildEnvironmentSchema.ts";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "electron-vite";

const sourceAlias = {
	"~": fileURLToPath(new URL("./src", import.meta.url)),
	"~electron": fileURLToPath(new URL("./electron", import.meta.url)),
	"~shared": fileURLToPath(new URL("./shared", import.meta.url)),
};

const serakkiBuild = SerakkiBuildEnvironmentSchema.parse({
	SERAKKI_MODE: process.env.SERAKKI_MODE,
});

export default defineConfig({
	main: {
		define: {
			__SERAKKI_BUILD__: JSON.stringify(serakkiBuild),
		},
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
					/^@ngrok\/ngrok(?:$|-)/,
					"fflate",
					"sharp",
				],
				input: {
					index: resolve("electron/main/index.ts"),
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
