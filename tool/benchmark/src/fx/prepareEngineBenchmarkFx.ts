import assert from "node:assert/strict";
import { Effect } from "effect";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { EngineBenchmarkUids } from "~benchmark/constant/EngineBenchmarkUids";
import { validateEngineBenchmarkGameplayFn } from "~benchmark/fn/validateEngineBenchmarkGameplayFn";
import { openEngineBenchmarkWorldFx } from "~benchmark/fx/openEngineBenchmarkWorldFx";
import type { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";

/** Settles the authored scenario's starting World through normal gameplay commands. */
export const prepareEngineBenchmarkFx = (
	input: EngineBenchmarkInputSchema.Type,
	binding: EngineBinding,
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const config = prepareGameConfigFn(input.config);
			const { startGameFn, startJobFn, checkpointFn } = yield* openEngineBenchmarkWorldFx(
				binding,
				readCoreGameConfigFn(config),
			);
			startGameFn();
			if (!input.ultra) {
				const started = checkpointFn();
				for (const item of started.state.items) {
					const productionUid = config.itemById.get(item.itemUid)?.production?.lines[0]?.uid;
					if (productionUid !== undefined) startJobFn(item.id, productionUid);
				}
			}
			const checkpoint = checkpointFn();
			if (input.gameplay === undefined && !input.ultra)
				assert.equal(
					input.config.items[EngineBenchmarkUids.items.lifetime_0].interval?.[0].intervalMs,
					7 * SimulationStepMs,
				);
			if (input.gameplay !== undefined)
				assert.deepEqual(
					validateEngineBenchmarkGameplayFn({
						state: checkpoint.state,
						spaces: config.spaces,
						itemById: config.itemById,
						requested: input.gameplay,
					}),
					[],
				);
			return checkpoint;
		}),
	);
