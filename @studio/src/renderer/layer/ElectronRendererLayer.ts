import { GameWorkerTransportFx } from "~/game-worker/context/GameWorkerTransportFx";
import { createElectronGameWorkerTransportFx } from "~/game-worker/fx/createElectronGameWorkerTransportFx";
import { Effect, Layer } from "effect";
import { DeveloperMode } from "~/renderer/service/DeveloperMode";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { HttpBackendLayer } from "~studio/renderer/layer/HttpBackendLayer";
import { StudioConnection } from "~studio/client/service/StudioConnection";
import { createStudioConnectionFx } from "~studio/client/fx/createStudioConnectionFx";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/renderer/fx/createRendererLifecycleFx";
import { Clipboard } from "~studio/clipboard/service/Clipboard";
import { createElectronClipboardFx } from "~studio/clipboard/fx/createElectronClipboardFx";
import { ApplicationUserData } from "~/data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/data/fx/createElectronApplicationUserDataFx";
import { NativeWindowMode } from "~/window-mode/service/NativeWindowMode";
import { createElectronNativeWindowModeFx } from "~/window-mode/fx/createElectronNativeWindowModeFx";
import { StudioProjectTransfer } from "~studio/project-authoring/service/StudioProjectTransfer";
import { createElectronStudioProjectTransferFx } from "~studio/project-authoring/fx/createElectronStudioProjectTransferFx";
import { StudioProjectDirectoryHost } from "~studio/project-authoring/service/StudioProjectDirectoryHost";
import { createElectronStudioProjectDirectoryHostFx } from "~studio/project-authoring/fx/createElectronStudioProjectDirectoryHostFx";
import { DiagnosticsFiles } from "~/diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/diagnostics/fx/createElectronDiagnosticsFilesFx";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { createHttpApplicationDiagnosticsFx } from "~/diagnostics/fx/createHttpApplicationDiagnosticsFx";
import { diagnosticsBatchFn } from "~studio/diagnostics/serverfn/diagnosticsBatchFn";

const DesktopDiagnosticsLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* StudioConnection;
		return Layer.effect(
			ApplicationDiagnostics,
			createHttpApplicationDiagnosticsFx(connection, diagnosticsBatchFn),
		);
	}),
);

// Every native getter runs after host acquisition, never while modules or command Atoms load.
const NativeHostLayer = Layer.mergeAll(
	Layer.succeed(
		GameWorkerTransportFx,
		createElectronGameWorkerTransportFx((id) => window.serakkiStudio.engine.closeFn(id)),
	),
	Layer.effect(
		DeveloperMode,
		Effect.promise(() => window.serakkiStudio.development.readFn()),
	),
	Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry),
	Layer.effect(
		RendererLifecycle,
		createRendererLifecycleFx(() => window.serakkiStudio.lifecycle),
	),
	Layer.effect(
		Clipboard,
		createElectronClipboardFx(() => window.serakkiStudio.clipboard),
	),
	Layer.effect(
		ApplicationUserData,
		createElectronApplicationUserDataFx(() => window.serakkiStudio.userData),
	),
	Layer.effect(
		NativeWindowMode,
		createElectronNativeWindowModeFx(() => window.serakkiStudio.window),
	),
	Layer.effect(
		StudioProjectTransfer,
		createElectronStudioProjectTransferFx(() => window.serakkiStudio.studio),
	),
	Layer.effect(
		StudioProjectDirectoryHost,
		createElectronStudioProjectDirectoryHostFx(() => window.serakkiStudio.studio),
	),
	Layer.effect(
		DiagnosticsFiles,
		createElectronDiagnosticsFilesFx(() => window.serakkiStudio.diagnostics),
	),
);
/** Electron contributes OS capabilities; all client data operations use the shared HTTP Layer. */
export const ElectronRendererLayer = HttpBackendLayer.pipe(
	Layer.provideMerge(DesktopDiagnosticsLayer),
	Layer.provideMerge(
		Layer.effect(
			StudioConnection,
			createStudioConnectionFx({
				baseUrl: "/api",
				bindClientFn: (clientId) => window.serakkiStudio.backend.bindClientFn(clientId),
			}).pipe(Effect.orDie),
		),
	),
	Layer.provideMerge(NativeHostLayer),
);
