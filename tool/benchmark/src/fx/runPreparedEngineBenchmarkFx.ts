import assert from "node:assert/strict";
import { Effect } from "effect";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { summarizeEngineBenchmarkFn } from "~benchmark/fn/summarizeEngineBenchmarkFn";
import { openEngineBenchmarkWorldFx } from "~benchmark/fx/openEngineBenchmarkWorldFx";
import { validateEngineBenchmarkActivityFx } from "~benchmark/fx/validateEngineBenchmarkActivityFx";
import type { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";

const warmupSteps = 350;
const halfSteps = 350;
const populationCheckpointSteps = 50;

/** Time one gameplay tick through the host binding. Validate activity and World admission outside timing. */
export const runPreparedEngineBenchmarkFx = (
	input: EngineBenchmarkInputSchema.Tick,
	checkpoint: CheckpointSchema.Type,
	binding: EngineBinding,
) =>
	Effect.gen(function* () {
		const config = prepareGameConfigFn(input.config);
		const materialLines = new Set(
			Object.values(input.config.items).flatMap(
				(item) =>
					item.production?.lines
						.filter((line) => line.input.some((entry) => entry.type === "materials"))
						.map(({ uid }) => uid) ?? [],
			),
		);
		const core = readCoreGameConfigFn(config);
		const { samples, starts, final } = yield* Effect.scoped(
			Effect.gen(function* () {
				const { checkpointFn, measureTickFn } = yield* openEngineBenchmarkWorldFx(
					binding,
					core,
					checkpoint,
				);
				for (let step = 0; step < warmupSteps; step++) measureTickFn();

				const starts = [
					checkpointFn(),
				];
				const samples: number[] = [];
				for (let step = 1; step <= 2 * halfSteps; step++) {
					samples.push(measureTickFn());
					if (step % populationCheckpointSteps !== 0 && step !== halfSteps) continue;
					const observed = checkpointFn();
					if (step === halfSteps) starts.push(observed);
					const { items, jobs } = observed.state;
					const paidItems = input.ultra
						? jobs.filter((job) => materialLines.has(job.productionUid)).length
						: 0;
					assert.equal(
						items.length + paidItems,
						checkpoint.state.items.length,
						"Benchmark population changed",
					);
				}
				return {
					samples,
					starts,
					final: checkpointFn(),
				};
			}),
		);
		yield* Effect.scoped(openEngineBenchmarkWorldFx(binding, core, final));
		// The checkpoint carries the exact world and random stream at each half's boundary.
		for (const start of starts) {
			yield* Effect.scoped(
				Effect.gen(function* () {
					const { checkpointFn, advanceTickFn } = yield* openEngineBenchmarkWorldFx(
						binding,
						core,
						start,
					);
					yield* validateEngineBenchmarkActivityFx(start.state, halfSteps, () => {
						advanceTickFn();
						return checkpointFn().state;
					});
				}),
			);
		}
		return summarizeEngineBenchmarkFn(samples);
	});
