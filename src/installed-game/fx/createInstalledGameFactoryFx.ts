import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { Clock, Effect } from "effect";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import type { InstalledGameFactory } from "~/installed-game/service/InstalledGameFactory";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";

/** Pins only the host dependencies needed by future Game creation; every request owns a fresh session. */
export const createInstalledGameFactoryFx = Effect.fn("createInstalledGameFactoryFx")(function* (
	runRendererEffectFn: createGameFx.Props["runRendererEffectFn"],
) {
	const lifecycle = yield* RendererLifecycle;
	const registry = yield* AtomRegistry.AtomRegistry;
	const cheatPreferences = yield* CheatAvailabilityPreferences;
	const directoryStorage = yield* GameDirectoryStorage;
	const saveStorage = yield* GameSaveStorage;
	const simpleModePreferences = yield* SimpleModePreferences;
	const clock = yield* Clock.Clock;
	const onboardingPreferences = yield* GameOnboardingPreferences;
	const diagnostics = yield* ApplicationDiagnostics;
	const incidentStorage = yield* GameIncidentStorage;
	return {
		createFx: Effect.fn("InstalledGameFactory.createFx")((packageId: string) =>
			createGameFx({
				packageId,
				runRendererEffectFn,
			}).pipe(
				Effect.provideService(RendererLifecycle, lifecycle),
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(CheatAvailabilityPreferences, cheatPreferences),
				Effect.provideService(GameDirectoryStorage, directoryStorage),
				Effect.provideService(GameSaveStorage, saveStorage),
				Effect.provideService(SimpleModePreferences, simpleModePreferences),
				Effect.provideService(Clock.Clock, clock),
				Effect.provideService(GameOnboardingPreferences, onboardingPreferences),
				Effect.provideService(ApplicationDiagnostics, diagnostics),
				Effect.provideService(GameIncidentStorage, incidentStorage),
			),
		),
	} satisfies InstalledGameFactory;
});
