import { GameWorkerTransportFx } from "~/game-worker/context/GameWorkerTransportFx";
import { createElectronGameWorkerTransportFx } from "~/game-worker/fx/createElectronGameWorkerTransportFx";
import { Effect, Layer } from "effect";
import { match, P } from "ts-pattern";
import { DeveloperMode } from "~/renderer/service/DeveloperMode";
import { BackendConnection } from "~/client/service/BackendConnection";
import { createBackendConnectionFx } from "~/client/fx/createBackendConnectionFx";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/renderer/fx/createRendererLifecycleFx";
import { ApplicationUserData } from "~/data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/data/fx/createElectronApplicationUserDataFx";
import { ApplicationHardReset } from "~/data/service/ApplicationHardReset";
import { createElectronApplicationHardResetFx } from "~/data/fx/createElectronApplicationHardResetFx";
import { NativeWindowMode } from "~/window-mode/service/NativeWindowMode";
import { createElectronNativeWindowModeFx } from "~/window-mode/fx/createElectronNativeWindowModeFx";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { DiagnosticsFiles } from "~/diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/diagnostics/fx/createElectronDiagnosticsFilesFx";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { createHttpApplicationDiagnosticsFx } from "~/diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { diagnosticsBatchFn } from "~/diagnostics/serverfn/diagnosticsBatchFn";
import { PackageAudio } from "~/game-audio/service/PackageAudio";
import { createPackageAudioFx } from "~/game-audio/fx/createPackageAudioFx";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { createHttpPreferencesFx } from "~/settings/fx/createHttpPreferencesFx";
import { Preferences } from "~/settings/service/Preferences";
import { InstalledGameLayer } from "~/installed-game/layer/InstalledGameLayer";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";

// Every native getter runs after host acquisition, never while modules or command Atoms load.
const NativeHostLayer = Layer.mergeAll(
	Layer.succeed(
		GameWorkerTransportFx,
		createElectronGameWorkerTransportFx((id) => window.serakki.engine.closeFn(id)),
	),
	Layer.effect(
		DeveloperMode,
		Effect.promise(() => window.serakki.development.readFn()),
	),
	Layer.effect(
		RendererLifecycle,
		createRendererLifecycleFx(() => window.serakki.lifecycle),
	),
	Layer.effect(
		ApplicationUserData,
		createElectronApplicationUserDataFx(() => window.serakki.userData),
	),
	Layer.effect(
		ApplicationHardReset,
		createElectronApplicationHardResetFx(() => window.serakki.userData),
	),
	Layer.effect(
		NativeWindowMode,
		createElectronNativeWindowModeFx(() => window.serakki.window),
	),
	Layer.succeed(GameDirectorySelection, {
		selectImportDirectoryFx: Effect.tryPromise({
			try: () => window.serakki.directory.selectImportFileFn(),
			catch: (cause) => cause,
		}),
	}),
);

/** Native renderer data and diagnostics use the admitted local HTTP connection. */
const BackendLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		// One ordered client serves Game's player preferences and their shared core.
		const preferencesLayer = Layer.effect(Preferences, PlayerPreferences).pipe(
			Layer.provideMerge(
				Layer.effect(PlayerPreferences, createHttpPreferencesFx(connection)),
			),
		);
		const dataLayer = Layer.mergeAll(
			preferencesLayer,
			Layer.effect(GameDirectoryStorage, createHttpGameDirectoryStorageFx(connection)),
			Layer.effect(GameSaveStorage, createHttpGameSaveStorageFx(connection)),
			Layer.effect(
				ApplicationDiagnostics,
				createHttpApplicationDiagnosticsFx(connection, diagnosticsBatchFn),
			),
		);
		return Layer.mergeAll(
			InstalledGameLayer,
			Layer.effect(GameDirectoryCatalog, createGameDirectoryCatalogFx()),
		).pipe(Layer.provideMerge(dataLayer));
	}),
);

/** The open Game, a failed opening or a frozen fail-stop Game names the saves a support export carries. */
const readOpenPackageIdFn = (state: GameEngineResourceFx.State): string | null =>
	match(state)
		.with(
			{
				_tag: "Active",
			},
			({ resource }) => resource.game.directory.packageId,
		)
		.with(
			{
				_tag: "Failed",
			},
			({ failure }) => failure.packageId,
		)
		.with(
			{
				_tag: "Broken",
			},
			({ frozen }) => frozen?.game.directory.packageId ?? null,
		)
		.with(
			{
				_tag: P.union("Idle", "Closed"),
			},
			() => null,
		)
		.exhaustive();

const DiagnosticsFilesLayer = Layer.effect(
	DiagnosticsFiles,
	Effect.gen(function* () {
		const games = yield* GameEngineResourceFx;
		return yield* createElectronDiagnosticsFilesFx(
			() => window.serakki.diagnostics,
			games.currentFx.pipe(Effect.map(readOpenPackageIdFn)),
		);
	}),
);

/** Electron contributes OS capabilities; all client data operations use the local HTTP backend. */
export const ElectronRendererLayer = Layer.mergeAll(
	Layer.effect(PackageAudio, createPackageAudioFx()),
	DiagnosticsFilesLayer,
).pipe(
	Layer.provideMerge(BackendLayer),
	Layer.provideMerge(
		Layer.effect(
			BackendConnection,
			createBackendConnectionFx({
				baseUrl: "/api",
				bindClientFn: (clientId) => window.serakki.backend.bindClientFn(clientId),
			}).pipe(Effect.orDie),
		),
	),
	Layer.provideMerge(NativeHostLayer),
);
