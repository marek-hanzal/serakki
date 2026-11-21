import { Effect, Layer } from "effect";
import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { Preferences } from "~/application-settings/service/Preferences";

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
			const preferences = yield* Preferences;
			return yield* createGameEngineResourceServiceFx({
				clearSaveFx: saves.clearFx,
				createResourceFx: (packageId, recordCleanupExitFx) =>
					acquireGameEngineResourceFx({
						packageId,
						recordCleanupExitFx,
						createGameFx: (requestedPackageId) =>
							createGameFx({
								packageId: requestedPackageId,
								runRendererEffectFn,
							}).pipe(Effect.provideContext(context)),
						rememberPackageFx: (lastPackageId) =>
							preferences.updateFx({
								lastPackageId,
							}),
					}),
			});
		}),
	);
