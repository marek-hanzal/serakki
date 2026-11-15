import { Effect, type Layer } from "effect";

import { useGameFx } from "~test/support/useGameFx";
import type { GameLayerFx } from "~test/support/GameLayerFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	CraftTestUids as U,
	craftCompletionConfig,
} from "~test/production-job/fx/completeJobTransitionFx.craft.test/config";

type CraftItemId = typeof U.ordered | typeof U.random | typeof U.toolCraft | typeof U.sink;

export const runCraft = <A, E>(
	effect: Effect.Effect<A, E, Layer.Success<ReturnType<typeof GameLayerFx>>>,
) =>
	Effect.runSync(
		effect.pipe(
			useGameFx({
				config: craftCompletionConfig,
			}),
		),
	);

export const spawnCraftFx = Effect.fn("spawnCraftFx")(function* ({
	itemUid,
}: {
	readonly itemUid: CraftItemId;
	readonly quantity?: number;
}) {
	return yield* spawnItemFx({
		itemUid,
		spaceUid: U.home,
		position: {
			x: 0,
			y: 0,
		},
	});
});
