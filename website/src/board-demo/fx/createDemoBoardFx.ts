import { Effect, Exit, Scope } from "effect";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import campfire from "../config/campfire.json";

export interface DemoBoard {
	readonly closeFx: Effect.Effect<void>;
}

/** Acquires the real Engine and Pixi Board without desktop services or persistence. */
export const createDemoBoardFx = Effect.fn("createDemoBoardFx")(
	(host: HTMLElement, onFailureFn: () => void, dragThreshold: number) =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			const acquireFx = Effect.gen(function* () {
				const config = prepareGameConfigFn(GameConfigSchema.parse(campfire));
				const session = yield* Effect.acquireRelease(
					createGameSessionFx({
						config,
					}),
					(game) => game.disposeWithoutSaveFx.pipe(Effect.orDie),
				);
				yield* session.runFx(startFx());
				const playable = {
					...session,
					config,
					resources: Array.from(
						new Set(
							Array.from(config.itemById.values()).flatMap(
								(item) => item.artwork.default,
							),
						),
					).map((uid) => ({
						uid,
						type: "artwork" as const,
					})),
					getResourceUrlFn: (uid: string) => `/media/board-demo/${uid}.png`,
				} satisfies PlayableGame;
				const resource = yield* createGameEngineResourceFx(playable);
				const unsubscribeFn = resource.subscribeCriticalFailureFn(onFailureFn);
				yield* Effect.addFinalizer(() => Effect.sync(unsubscribeFn));
				const textures = yield* Effect.acquireRelease(createTextureStoreFx(), (store) =>
					store.closeFx.pipe(Effect.orDie),
				);
				yield* Effect.acquireRelease(
					createMainRuntimeFx({
						dragThreshold,
						showGridLines: false,
						game: resource.game,
						host,
						onActivateFn: () => undefined,
						onDropFn: (command) => resource.game.runFn(dropItemFx(command)),
						textures,
					}),
					(runtime) => runtime.closeFx,
				);
				return {
					closeFx: Scope.close(scope, Exit.void),
				} satisfies DemoBoard;
			});
			return yield* Scope.provide(scope)(acquireFx).pipe(
				Effect.onExit((exit) =>
					Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void,
				),
			);
		}),
);
