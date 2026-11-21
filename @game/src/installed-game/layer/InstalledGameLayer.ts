import { Effect, Layer } from "effect";
import { InstalledGameFactory } from "~/installed-game/service/InstalledGameFactory";
import { createInstalledGameFactoryFx } from "~/installed-game/fx/createInstalledGameFactoryFx";
import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import type { createGameFx } from "~/installed-game/fx/createGameFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";

/** One renderer-scoped installed authority pins the host stores for creation and finalization. */
export const InstalledGameLayer = (
	runRendererEffectFn: createGameFx.Props["runRendererEffectFn"],
) => {
	const factoryLayer = Layer.effect(
		InstalledGameFactory,
		createInstalledGameFactoryFx(runRendererEffectFn),
	);
	return Layer.unwrap(
		Effect.gen(function* () {
			const factory = yield* InstalledGameFactory;
			const saves = yield* GameSaveStorage;
			const lastPlayed = yield* LastPlayedPackage;
			return Layer.effect(
				GameEngineResourceFx,
				createGameEngineResourceServiceFx({
					clearSaveFx: saves.clearFx,
					createResourceFx: (packageId, recordCleanupExitFx) =>
						acquireGameEngineResourceFx({
							packageId,
							recordCleanupExitFx,
							createGameFx: factory.createFx,
							rememberPackageFx: lastPlayed.writeFx,
						}),
				}),
			);
		}),
	).pipe(Layer.provideMerge(factoryLayer));
};
