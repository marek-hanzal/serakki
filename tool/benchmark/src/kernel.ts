import { readFile, writeFile } from "node:fs/promises";
import { Effect } from "effect";
import { z } from "zod";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";
import { PreparedEngineBenchmarkSchema } from "~benchmark/schema/PreparedEngineBenchmarkSchema";
import { prepareEngineBenchmarkFx } from "~benchmark/fx/prepareEngineBenchmarkFx";
import { runPreparedEngineBenchmarkFx } from "~benchmark/fx/runPreparedEngineBenchmarkFx";

const mode = z
	.enum([
		"prepare",
		"native",
	])
	.parse(process.argv[2]);
const boundary = z
	.enum([
		"command",
		"snapshot",
	])
	.parse(process.argv[6] ?? "command");
const raw: unknown = JSON.parse(await readFile(process.argv[3], "utf8"));
const result = await Effect.runPromise(
	Effect.scoped(
		Effect.gen(function* () {
			if (mode === "prepare")
				return yield* prepareEngineBenchmarkFx(
					EngineBenchmarkInputSchema.parse(raw),
					yield* loadNativeGameEngineFx(process.argv[5]),
				);
			const startedAt = performance.now();
			const binding = yield* loadNativeGameEngineFx(process.argv[5]);
			const nativeModuleLoadMs = performance.now() - startedAt;
			return yield* runPreparedEngineBenchmarkFx({
				input: PreparedEngineBenchmarkSchema.parse(raw),
				binding,
				boundary,
				nativeModuleLoadMs,
			});
		}),
	),
);
await writeFile(process.argv[4], JSON.stringify(result) + "\n");
