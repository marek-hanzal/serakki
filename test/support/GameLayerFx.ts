import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Layer } from "effect";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { TickTestClockLayer } from "~test/game-tick/support/wakeTickAfterFx";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { TickLayerFx } from "~/game-tick/layer/TickLayerFx";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace GameLayerFx {
	export interface Props {
		config: GameConfigSchema.Type;
		state?: StateSchema.Type;
		speedUpMultiplier?: number;
		cheatsEnabledFx?: Effect.Effect<boolean>;
	}
}

/** Test-only composition of canonical Runtime and deterministic Tick without a live loop. */
export const GameLayerFx = ({
	config: canonicalConfig,
	state,
	speedUpMultiplier,
	cheatsEnabledFx,
}: GameLayerFx.Props) => {
	const config = prepareGameConfigFn(canonicalConfig);
	const makeGameLayer = (initialRuntime?: RuntimeSchema.Type) => {
		const runtime = GameRuntimeLayerFx({
			config,
			initialRuntime,
			cheatsEnabledFx,
		});
		const clock = TickTestClockLayer;
		const tick = TickLayerFx({
			speedUpMultiplier,
		}).pipe(Layer.provide(Layer.merge(runtime, clock)));
		return Layer.mergeAll(runtime, tick, clock);
	};

	if (state === undefined) return makeGameLayer();
	return Layer.unwrap(
		fromStateFx({
			state,
		}).pipe(Effect.provideService(GameConfigFx, config), Effect.map(makeGameLayer)),
	);
};
