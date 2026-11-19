import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
	envDir: false,
	publicDir: false,
	resolve: {
		dedupe: [
			"effect",
			"@effect/platform-node",
			"ts-pattern",
			"zod",
		],
		alias: {
			"~studio": fileURLToPath(new URL("../@studio/src", import.meta.url)),
			"~studio-electron": fileURLToPath(new URL("../@studio", import.meta.url)),
			"~cli": fileURLToPath(new URL("./src", import.meta.url)),
			"~": fileURLToPath(new URL("../@game/src", import.meta.url)),
		},
	},
	ssr: {
		noExternal: true,
	},
	build: {
		ssr: true,
		target: "node26",
		outDir: ".out/build",
		rolldownOptions: {
			input: {
				serakki: fileURLToPath(new URL("./src/serakki.ts", import.meta.url)),
				"imageProcessing.worker": fileURLToPath(
					new URL("./src/image-processing/worker/image.worker.ts", import.meta.url),
				),
			},
			external: [
				/^@jsquash\//,
			],
			output: {
				entryFileNames: "[name].mjs",
				chunkFileNames: "[name]-[hash].mjs",
			},
		},
	},
});
