import { Effect, Layer } from "effect";
import { createHttpApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createHttpCheatAvailabilityPreferencesFx } from "~/application-settings/fx/createHttpCheatAvailabilityPreferencesFx";
import { createHttpSoundPreferencesFx } from "~/application-settings/fx/createHttpSoundPreferencesFx";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { createHttpGameIncidentStorageFx } from "~/installed-game/fx/createHttpGameIncidentStorageFx";
import { createHttpLastPlayedPackageFx } from "~/installed-game/fx/createHttpLastPlayedPackageFx";
import { InstalledGameLayer } from "~/installed-game/layer/InstalledGameLayer";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";

/** One browser document owns its connection and installed resource; API acknowledgements are nonexclusive. */
export const HostedGameLayer = (apiUrl: string, fetchFn: typeof fetch) => {
	const hostLayer = Layer.mergeAll(
		Layer.effect(RendererLifecycle, createBrowserRendererLifecycleFx),
		Layer.succeed(
			TickClockFx,
			Effect.sync(() => performance.now()),
		),
	);
	const connectionLayer = Layer.effect(
		BackendConnection,
		createBackendConnectionFx({
			baseUrl: apiUrl,
			fetchFn,
			localEvents: false,
		}),
	);
	const dataLayer = Layer.unwrap(
		Effect.gen(function* () {
			const connection = yield* BackendConnection;
			return Layer.mergeAll(
				Layer.effect(GameDirectoryStorage, createHttpGameDirectoryStorageFx(connection)),
				Layer.effect(GameSaveStorage, createHttpGameSaveStorageFx(connection)),
				Layer.effect(
					ApplicationDiagnostics,
					createHttpApplicationDiagnosticsFx(connection),
				),
				Layer.effect(GameIncidentStorage, createHttpGameIncidentStorageFx(connection)),
				Layer.effect(LastPlayedPackage, createHttpLastPlayedPackageFx(connection)),
				Layer.effect(SoundPreferences, createHttpSoundPreferencesFx(connection)),
				Layer.effect(
					CheatAvailabilityPreferences,
					createHttpCheatAvailabilityPreferencesFx(connection),
				),
			);
		}),
	).pipe(Layer.provideMerge(connectionLayer), Layer.provideMerge(hostLayer));
	return InstalledGameLayer((effect) => RendererRuntime.runSync(effect)).pipe(
		Layer.provideMerge(dataLayer),
		Layer.orDie,
	);
};
