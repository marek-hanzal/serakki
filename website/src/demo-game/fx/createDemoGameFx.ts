import { Effect, Exit, Scope } from "effect";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import type { GameEngine } from "~/playable-game/type/GameEngine";

export interface DemoGame {
	readonly game: GameEngine;
	readonly closeFx: Effect.Effect<void>;
}

/** A canonical in-memory session with local artwork, independent of Pixi and desktop services. */
export const createDemoGameFx = Effect.fn("createDemoGameFx")(
	({
		config: authored,
		onFailureFn,
		getResourceUrlFn,
	}: {
		readonly config: GameConfigSchema.Type;
		readonly onFailureFn: () => void;
		readonly getResourceUrlFn: PlayableGame["getResourceUrlFn"];
	}) =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			const acquireFx = Effect.gen(function* () {
				const config = prepareGameConfigFn(authored);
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
							Array.from(config.itemById.values()).flatMap((item) => [
								...item.artwork.default,
								...item.lines.flatMap((line) =>
									line.artwork === undefined
										? []
										: [
												line.artwork,
											],
								),
							]),
						),
					).map((uid) => ({
						uid,
						type: "artwork" as const,
					})),
					getResourceUrlFn,
				} satisfies PlayableGame;
				const resource = yield* createGameEngineResourceFx(playable);
				const unsubscribeFn = resource.subscribeCriticalFailureFn(onFailureFn);
				yield* Effect.addFinalizer(() => Effect.sync(unsubscribeFn));
				return {
					game: resource.game,
					closeFx: Scope.close(scope, Exit.void),
				} satisfies DemoGame;
			});
			return yield* Scope.provide(scope)(acquireFx).pipe(
				Effect.onExit((exit) =>
					Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void,
				),
			);
		}),
);
