import { Effect, Layer } from "effect";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";

/** One renderer-scoped installed authority pins the host services for creation and finalization; every request owns a fresh Game session. */
export const InstalledGameLayer = (
	runRendererEffectFn: createGameFx.Props["runRendererEffectFn"],
) =>
	Layer.effect(
		GameEngineResourceFx,
		Effect.gen(function* () {
			const context =
				yield* Effect.context<Effect.Services<ReturnType<typeof createGameFx>>>();
			const saves = yield* GameSaveStorage;
			return yield* createGameEngineResourceServiceFx({
				clearSaveFx: saves.clearFx,
				// Package identity is checked by the directory load, before a Game exists.
				createResourceFx: (packageId) =>
					createGameFx({
						packageId,
						runRendererEffectFn,
					}).pipe(
						Effect.provideContext(context),
						Effect.flatMap(createGameEngineResourceFx),
					),
			});
		}),
	);
