import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { prepareEngineBenchmarkFx } from "~benchmark/fx/prepareEngineBenchmarkFx";
import { runPreparedEngineBenchmarkFx } from "~benchmark/fx/runPreparedEngineBenchmarkFx";
import { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";

const [inputPath, modulePath] = process.argv.slice(2);
const input = EngineBenchmarkInputSchema.parse(JSON.parse(await readFile(inputPath, "utf8")));
const result = await Effect.runPromise(
	Effect.scoped(
		Effect.gen(function* () {
			const binding = yield* loadNativeGameEngineFx(modulePath);
			const checkpoint = yield* prepareEngineBenchmarkFx(input, binding);
			return yield* runPreparedEngineBenchmarkFx(input, checkpoint, binding);
		}),
	),
);
process.stdout.write(JSON.stringify(result));
