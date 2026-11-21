import { resolve } from "node:path";
import { Effect } from "effect";
import { build } from "vite";

const directory = resolve(import.meta.dirname, "../..");
const root = resolve(directory, "../..");

/** Bundles the isolated correctness kernel with its generated codec. */
export const buildParityKernelFx = (outDir: string) =>
	Effect.promise(() =>
		build({
			envDir: false,
			publicDir: false,
			resolve: {
				dedupe: [
					"effect",
					"ts-pattern",
					"zod",
				],
				alias: {
					"~": resolve(root, "@game/src"),
					"~benchmark": resolve(root, "tool/benchmark/src"),
					"~parity": resolve(directory, "src"),
					"~protocol": resolve(directory, ".out/protocol"),
				},
			},
			ssr: {
				noExternal: true,
			},
			configFile: false,
			root: directory,
			logLevel: "warn",
			build: {
				target: "node26",
				rolldownOptions: {
					output: {
						entryFileNames: "[name].mjs",
						codeSplitting: false,
					},
				},
				ssr: resolve(directory, "src/kernel.ts"),
				outDir,
				sourcemap: true,
			},
		}),
	);
