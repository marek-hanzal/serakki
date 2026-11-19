import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const srcRoot = fileURLToPath(new URL("./src", import.meta.url));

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
			"~cli": srcRoot,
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
				serakki: join(srcRoot, "serakki.ts"),
				"imageProcessing.worker": join(srcRoot, "image-processing/worker/image.worker.ts"),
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
