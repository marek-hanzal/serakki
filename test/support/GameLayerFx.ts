import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Layer } from "effect";

import { TickTestClockLayer } from "~test/game-tick/support/wakeTickAfterFx";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { TickLayerFx } from "~/game-tick/layer/TickLayerFx";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";

export namespace GameLayerFx {
	export interface Props {
		config: GameConfigSchema.Type;
		checkpoint?: CheckpointSchema.Type;
		random?: GameRandomStateSchema.Type;
		speedUpMultiplier?: number;
		cheatsEnabledFx?: Effect.Effect<boolean>;
	}
}

/** Test-only composition of canonical Runtime and deterministic Tick without a live loop. */
export const GameLayerFx = ({
	config: canonicalConfig,
	checkpoint,
	random = [
		1,
		2,
		3,
		4,
	],
	speedUpMultiplier,
	cheatsEnabledFx,
}: GameLayerFx.Props) => {
	const config = prepareGameConfigFn(canonicalConfig);
	const runtime = GameRuntimeLayerFx({
		config,
		checkpoint,
		random,
		cheatsEnabledFx,
	});
	const clock = TickTestClockLayer;
	const tick = TickLayerFx({
		speedUpMultiplier,
	}).pipe(Layer.provide(Layer.merge(runtime, clock)));
	return Layer.mergeAll(runtime, tick, clock);
};
