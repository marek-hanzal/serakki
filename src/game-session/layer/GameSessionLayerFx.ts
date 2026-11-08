import { Effect, Layer } from "effect";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameLoopLayerFx } from "~/game-tick/layer/GameLoopLayerFx";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { TickLayerFx } from "~/game-tick/layer/TickLayerFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

interface GameSessionLayerProps {
	config: GameConfig;
	state?: StateSchema.Type;
	intervalMs?: number;
	startPaused?: boolean;
	speedUpMultiplier?: number;
	cheatsEnabledFx?: Effect.Effect<boolean>;
	onFatalErrorFn?: (cause: unknown) => void;
}

/** Combines one game core with its scoped production loop. */
export const GameSessionLayerFx = ({
	config,
	state,
	intervalMs,
	startPaused,
	speedUpMultiplier,
	cheatsEnabledFx,
	onFatalErrorFn,
}: GameSessionLayerProps) => {
	const makeSessionLayer = (initialRuntime?: RuntimeSchema.Type) => {
		const runtime = GameRuntimeLayerFx({
			config,
			initialRuntime,
			cheatsEnabledFx,
		});
		const tick = TickLayerFx({
			speedUpMultiplier,
		}).pipe(Layer.provide(runtime));
		const core = Layer.merge(runtime, tick);
		const loop = GameLoopLayerFx({
			intervalMs,
			startPaused,
			onFatalErrorFn,
		}).pipe(Layer.provide(core));
		return Layer.merge(core, loop);
	};

	if (state === undefined) return makeSessionLayer();
	return Layer.unwrap(
		fromStateFx({
			state,
		}).pipe(Effect.provideService(GameConfigFx, config), Effect.map(makeSessionLayer)),
	);
};
