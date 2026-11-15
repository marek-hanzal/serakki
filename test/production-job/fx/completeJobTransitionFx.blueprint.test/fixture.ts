import { Effect, type Layer } from "effect";

import { useGameFx } from "~test/support/useGameFx";
import type { GameLayerFx } from "~test/support/GameLayerFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	BlueprintTestUids as U,
	blueprintConfig,
} from "~test/production-job/fx/completeJobTransitionFx.blueprint.test/config";

export const spawnBlueprintFx = Effect.fn("spawnBlueprintFx")(function* ({
	itemUid,
	x,
	y,
}: {
	itemUid: typeof U.blueprint;
	x: number;
	y: number;
}) {
	return yield* spawnItemFx({
		itemUid,
		spaceUid: U.home,
		position: {
			x,
			y,
		},
	});
});

export const runBlueprint = <A, E>(
	effect: Effect.Effect<A, E, Layer.Success<ReturnType<typeof GameLayerFx>>>,
) =>
	Effect.runSync(
		effect.pipe(
			useGameFx({
				config: blueprintConfig,
			}),
		),
	);
