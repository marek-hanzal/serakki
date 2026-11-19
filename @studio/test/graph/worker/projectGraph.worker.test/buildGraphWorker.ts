import { isMatching, P } from "ts-pattern";
import { resolve } from "node:path";
import { build } from "vite";
import { sourceAliases } from "../../../../vite.aliases.ts";

/** Build the production browser entry, without replacing graph compilation or query code. */
export const buildGraphWorkerFn = async () => {
	const built = await build({
		configFile: false,
		logLevel: "silent",
		resolve: {
			alias: sourceAliases,
		},
		build: {
			write: false,
			minify: true,
			lib: {
				entry: resolve("src/graph/worker/projectGraph.worker.ts"),
				formats: [
					"es",
				],
				fileName: "graph",
			},
		},
	});
	const bundle = Array.isArray(built) ? built[0] : built;
	if (
		!isMatching(
			{
				output: P._,
			},
			bundle,
		)
	)
		throw new Error("Expected one browser worker bundle.");
	const chunk = bundle.output.find((output) =>
		isMatching(
			{
				type: "chunk",
			},
			output,
		),
	);
	if (chunk === undefined) throw new Error("Missing browser worker entry.");
	return chunk.code;
};
