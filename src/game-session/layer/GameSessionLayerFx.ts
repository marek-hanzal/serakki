import { Effect, Layer } from "effect";
import { GameLoopLayerFx } from "~/game-tick/layer/GameLoopLayerFx";
import { GameSessionHydrationError } from "~/game-session/error/GameSessionHydrationError";
import { TickLayerFx } from "~/game-tick/layer/TickLayerFx";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";

interface GameSessionLayerProps {
	config: GameConfig;
	checkpoint?: CheckpointSchema.Type;
	startPaused?: boolean;
	speedUpMultiplier?: number;
	cheatsEnabledFx?: Effect.Effect<boolean>;
	onFatalErrorFn?: (cause: unknown) => void;
}

/** Combines one checkpoint-aware game core with its scoped production loop. */
export const GameSessionLayerFx = ({
	config,
	checkpoint,
	startPaused,
	speedUpMultiplier,
	cheatsEnabledFx,
	onFatalErrorFn,
}: GameSessionLayerProps) => {
	const loaded = GameRuntimeLayerFx({
		config,
		checkpoint,
		cheatsEnabledFx,
	});
	const runtime = loaded.pipe(
		Layer.catch((cause) =>
			Layer.effectContext(
				Effect.fail(
					checkpoint === undefined
						? cause
						: new GameSessionHydrationError({
								cause,
							}),
				),
			),
		),
	);
	const tick = TickLayerFx({
		speedUpMultiplier,
	}).pipe(Layer.provide(runtime));
	const core = Layer.merge(runtime, tick);
	const loop = GameLoopLayerFx({
		startPaused,
		onFatalErrorFn,
	}).pipe(Layer.provide(core));
	return Layer.merge(core, loop);
};
