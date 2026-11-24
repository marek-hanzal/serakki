import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { NestedInventoryBenchmarkScenario } from "~benchmark/constant/NestedInventoryBenchmarkScenario";
import { prepareEngineBenchmarkFx } from "~benchmark/fx/prepareEngineBenchmarkFx";
import { runNestedInventoryBenchmarkFx } from "~benchmark/fx/runNestedInventoryBenchmarkFx";
import { runPreparedEngineBenchmarkFx } from "~benchmark/fx/runPreparedEngineBenchmarkFx";
import { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";

const [inputPath, modulePath] = process.argv.slice(2);
const input = EngineBenchmarkInputSchema.parse(JSON.parse(await readFile(inputPath, "utf8")));
const result = await Effect.runPromise(
	Effect.scoped(
		Effect.gen(function* () {
			const binding = yield* loadNativeGameEngineFx(modulePath);
			return yield* match(input)
				.with(
					{
						kind: "tick",
					},
					(tick) =>
						Effect.gen(function* () {
							const checkpoint = yield* prepareEngineBenchmarkFx(tick, binding);
							return yield* runPreparedEngineBenchmarkFx(tick, checkpoint, binding);
						}),
				)
				.with(
					{
						kind: NestedInventoryBenchmarkScenario.name,
					},
					({ config }) => runNestedInventoryBenchmarkFx(config, binding),
				)
				.exhaustive();
		}),
	),
);
process.stdout.write(JSON.stringify(result));
