import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { readGameBoardActorsFx } from "~/game-view/fx/readGameBoardActorsFx";
import { readTileActorFromViewFx } from "~/tile-presentation/fx/readTileActorFromViewFx";

/** In-process callers share the same semantic projection as Worker consumers. */
export const readTileActorsFx = Effect.fnUntraced(function* ({
	game,
	runtime,
}: {
	readonly game: Pick<GameEngine, "config" | "getResourceUrlFn">;
	readonly runtime: RuntimeSchema.Type;
}) {
	const actors = yield* readGameBoardActorsFx({
		runtime,
	}).pipe(
		Effect.provideService(GameConfigFx, game.config),
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	return yield* Effect.forEach(actors, (actor) =>
		readTileActorFromViewFx({
			actor,
			space: runtime.currentSpace,
			game,
		}),
	);
});
