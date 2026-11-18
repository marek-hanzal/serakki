import type { GameInteractionControl } from "~/tile-interaction/type/GameInteractionControl";
import { Effect } from "effect";

/** Parent textures stay alive until every admitted scene has completed acquisition rollback or teardown. */
export const createGameInteractionControlFx = Effect.fn("createGameInteractionControlFx")(
	function* () {
		const scenes = new Set<GameInteractionControl.Scene>();
		let closed = false;
		const closeExitFx = yield* Effect.cached(
			Effect.gen(function* () {
				closed = true;
				yield* Array.from(scenes).reduce(
					(cleanupFx, scene) => cleanupFx.pipe(Effect.ensuring(scene.closeFx)),
					Effect.void,
				);
			}).pipe(
				Effect.ensuring(Effect.sync(() => scenes.clear())),
				Effect.exit,
				Effect.uninterruptible,
			),
		);
		return {
			cancelFx: Effect.sync(() => {
				if (closed) return;
				for (const scene of scenes) scene.cancelFn();
			}),
			registerFx: Effect.fn("GameInteractionControl.registerFx")((scene) =>
				Effect.sync(() => {
					if (closed) return null;
					scenes.add(scene);
					return () => {
						scenes.delete(scene);
					};
				}),
			),
			closeFx: closeExitFx.pipe(
				Effect.flatMap((exit) => exit),
				Effect.uninterruptible,
			),
		} satisfies GameInteractionControl;
	},
);
