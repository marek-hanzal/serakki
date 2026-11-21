import type { z } from "zod";
import assert from "node:assert/strict";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import {
	createStartedEngineFixtureFx,
	restoreEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { PlacementTestUids as U, placementTestConfig } from "./placementTestConfig";

export namespace createPlacementFixtureFx {
	export interface Props {
		readonly config?: GameConfigSchema.Type;
		readonly outcome?: readonly z.infer<typeof OutcomeSchema>[];
		readonly checkpoint?: CheckpointSchema.Type;
	}
}

/** `outcome` becomes the Origin's 100 ms Interval, so placement executes through one ordinary atomic C++ Tick. */
export const createPlacementFixtureFx = Effect.fn("createPlacementFixtureFx")(function* ({
	config: authored = placementTestConfig,
	outcome,
	checkpoint,
}: createPlacementFixtureFx.Props = {}) {
	const config = GameConfigSchema.parse(authored);
	if (outcome !== undefined)
		config.items[U.origin]!.interval = [
			{
				uid: 900001,
				intervalMs: 100,
				type: "sequence",
				outcome: [
					...outcome,
				],
			},
		];
	const prepared = prepareGameConfigFn(config);
	const fixture =
		checkpoint === undefined
			? yield* createStartedEngineFixtureFx({
					config: prepared,
				})
			: yield* restoreEngineFixtureFx(prepared, checkpoint);
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => {
			assert.partialDeepStrictEqual(fixture.binding.decodeFn(fixture.engine.inspectWorld()), {
				worldIntegrity: true,
			});
		}),
	);
	return fixture;
});
