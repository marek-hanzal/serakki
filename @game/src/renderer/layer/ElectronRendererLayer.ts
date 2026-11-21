import { GameWorkerTransportFx } from "~/game-worker/context/GameWorkerTransportFx";
import { createElectronGameWorkerTransportFx } from "~/game-worker/fx/createElectronGameWorkerTransportFx";
import { PlatformOverlay } from "~/platform-overlay/service/PlatformOverlay";
import { createElectronPlatformOverlayFx } from "~/platform-overlay/fx/createElectronPlatformOverlayFx";
import { Effect, Layer } from "effect";
import { DeveloperMode } from "~/renderer/service/DeveloperMode";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { HttpBackendLayer } from "~/renderer/layer/HttpBackendLayer";
import { BackendConnection } from "~/client/service/BackendConnection";
import { createBackendConnectionFx } from "~/client/fx/createBackendConnectionFx";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/renderer/fx/createRendererLifecycleFx";
import { ApplicationUserData } from "~/data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/data/fx/createElectronApplicationUserDataFx";
import { ApplicationHardReset } from "~/data/service/ApplicationHardReset";
import { createElectronApplicationHardResetFx } from "~/data/fx/createElectronApplicationHardResetFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { createElectronGameDirectorySelectionFx } from "~/game-catalog/fx/createElectronGameDirectorySelectionFx";
import { DiagnosticsFiles } from "~/diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/diagnostics/fx/createElectronDiagnosticsFilesFx";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { createHttpApplicationDiagnosticsFx } from "~/diagnostics/fx/createHttpApplicationDiagnosticsFx";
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
		ApplicationHardReset,
		createElectronApplicationHardResetFx(() => window.serakki.userData),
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
