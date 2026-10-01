import { Clock, Effect } from "effect";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import type { InstalledGameFactory } from "~/installed-game/service/InstalledGameFactory";
import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

/** Pins only the host dependencies needed by future Game creation; every request owns a fresh session. */
export const createInstalledGameFactoryFx = Effect.fn("createInstalledGameFactoryFx")(function* (
	runRendererEffectFn: createGameFx.Props["runRendererEffectFn"],
) {
	const serapackStorage = yield* SerapackStorage;
	const saveStorage = yield* GameSaveStorage;
	const clock = yield* Clock.Clock;
	const identityFx = yield* RuntimeIdentityFx;
	return {
		createFx: Effect.fn("InstalledGameFactory.createFx")((packageId: string) =>
			createGameFx({
				packageId,
				runRendererEffectFn,
			}).pipe(
				Effect.provideService(SerapackStorage, serapackStorage),
				Effect.provideService(GameSaveStorage, saveStorage),
				Effect.provideService(Clock.Clock, clock),
				Effect.provideService(RuntimeIdentityFx, identityFx),
			),
		),
	} satisfies InstalledGameFactory;
});
