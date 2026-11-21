import { GameWorkerTransportFx } from "~/game-worker/context/GameWorkerTransportFx";
import { createElectronGameWorkerTransportFx } from "~/game-worker/fx/createElectronGameWorkerTransportFx";
import { PlatformOverlay } from "~/platform-overlay/service/PlatformOverlay";
import { createElectronPlatformOverlayFx } from "~/platform-overlay/fx/createElectronPlatformOverlayFx";
import { Effect, Layer } from "effect";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { HttpBackendLayer } from "~/application-runtime/layer/HttpBackendLayer";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/application-data/fx/createElectronApplicationUserDataFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { createElectronGameDirectorySelectionFx } from "~/game-catalog/fx/createElectronGameDirectorySelectionFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createHttpApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { PackageAudio } from "~/game-audio/service/PackageAudio";
import { createPackageAudioFx } from "~/game-audio/fx/createPackageAudioFx";

const DesktopDiagnosticsLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		return Layer.effect(ApplicationDiagnostics, createHttpApplicationDiagnosticsFx(connection));
	}),
);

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
		PlatformOverlay,
		createElectronPlatformOverlayFx(() => window.serakki.overlay),
	),
	Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry),
	Layer.effect(
		RendererLifecycle,
		createRendererLifecycleFx(() => window.serakki.lifecycle),
	),
	Layer.effect(
		ApplicationUserData,
		createElectronApplicationUserDataFx(() => window.serakki.userData),
	),
	Layer.effect(
		WindowModePreferences,
		createElectronWindowModePreferencesFx(() => window.serakki.window),
	),
	Layer.effect(
		GameDirectorySelection,
		createElectronGameDirectorySelectionFx(() => window.serakki.directory.selectImportFileFn()),
	),
	Layer.effect(
		DiagnosticsFiles,
		createElectronDiagnosticsFilesFx(() => window.serakki.diagnostics),
	),
);
/** Electron contributes OS capabilities; all client data operations use the shared HTTP Layer. */
export const ElectronRendererLayer = Layer.effect(PackageAudio, createPackageAudioFx()).pipe(
	Layer.provideMerge(
		HttpBackendLayer.pipe(
			Layer.provideMerge(DesktopDiagnosticsLayer),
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
		),
	),
);
