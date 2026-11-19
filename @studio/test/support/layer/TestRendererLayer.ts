import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { createPreferencesFx } from "~studio/application-settings/fx/createPreferencesFx";
import { createTestStudioResourceReplacementFx } from "~test/support/fx/createTestStudioResourceReplacementFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { StudioProjectDirectoryHost } from "~studio/project-authoring/service/StudioProjectDirectoryHost";
import { createElectronStudioProjectDirectoryHostFx } from "~studio/project-authoring/fx/createElectronStudioProjectDirectoryHostFx";
import { Effect, Fiber, Layer, type Scope } from "effect";
import { vi } from "vitest";
import type { createGameWorkerClientFx as GameWorkerClientFactory } from "~/game-worker/fx/createGameWorkerClientFx";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import { createTestStudioBuildRepositoryFx } from "~test/support/fx/createTestStudioBuildRepositoryFx";
import { createTestProjectRepositoryFx } from "~test/support/fx/createTestProjectRepositoryFx";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { createTestStudioProjectHostFx } from "~test/support/fx/createTestStudioProjectHostFx";
import { StudioProjectTransfer } from "~studio/project-authoring/service/StudioProjectTransfer";
import { createElectronStudioProjectTransferFx } from "~studio/project-authoring/fx/createElectronStudioProjectTransferFx";
import { StudioProjectDirectories } from "~studio/project-authoring/service/StudioProjectDirectories";
import { createTestStudioProjectDirectoriesFx } from "~test/support/fx/createTestStudioProjectDirectoriesFx";
import { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";
import { createTestStudioMcpFx } from "~test/support/fx/createTestStudioMcpFx";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { createTestStudioResourceFilesFx } from "~test/support/fx/createTestStudioResourceFilesFx";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createTestSoundPreferencesFx } from "~test/support/fx/createTestSoundPreferencesFx";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { Clipboard } from "~studio/clipboard/service/Clipboard";
import { createElectronClipboardFx } from "~studio/clipboard/fx/createElectronClipboardFx";
import { CliInstallation } from "~studio/cli-installation/service/CliInstallation";
import { createElectronCliInstallationFx } from "~studio/cli-installation/fx/createElectronCliInstallationFx";
import { ShellCompletionInstallation } from "~studio/cli-installation/service/ShellCompletionInstallation";
import { createElectronShellCompletionInstallationFx } from "~studio/cli-installation/fx/createElectronShellCompletionInstallationFx";
import { ApplicationUserData } from "~studio/application-data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~studio/application-data/fx/createElectronApplicationUserDataFx";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
// Refresh acquires a real Board session. Use the test host's scoped MessageChannel
// through the same Worker constructor as the application.
vi.mock("~/game-worker/fx/createGameWorkerClientFx", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/game-worker/fx/createGameWorkerClientFx")>();
	const defaultWorker = globalThis.Worker;
	return {
		createGameWorkerClientFx: (props: GameWorkerClientFactory.Props) =>
			Effect.gen(function* () {
				const clientFx = original.createGameWorkerClientFx(props);
				if (globalThis.Worker !== defaultWorker) return yield* clientFx;
				const transport = yield* createGameWorkerTransportFixtureFx();
				const context = yield* Effect.context<Scope.Scope>();
				return yield* Effect.uninterruptibleMask((restore) =>
					Effect.suspend(() => {
						const previous = Object.getOwnPropertyDescriptor(globalThis, "Worker");
						Object.defineProperty(globalThis, "Worker", {
							configurable: true,
							value: transport.Worker,
							writable: true,
						});
						try {
							// The client constructs its Worker before suspending for session.open.
							const opening = Effect.runForkWith(context)(restore(clientFx));
							return restore(Fiber.join(opening)).pipe(
								Effect.onInterrupt(() => Fiber.interrupt(opening)),
							);
						} finally {
							if (previous === undefined)
								Reflect.deleteProperty(globalThis, "Worker");
							else Object.defineProperty(globalThis, "Worker", previous);
						}
					}),
				);
			}),
	};
});
const RendererAtomRegistryLayer = Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry);
// Native groups are resolved at invocation: command Atom construction must not
// require a mounted preload bridge during SSR or renderer-module admission.
const StudioCapabilitiesLayer = Layer.mergeAll(
	Layer.effect(
		StudioBuildRepository,
		createTestStudioBuildRepositoryFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		ProjectRepository,
		createTestProjectRepositoryFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		StudioProjectHost,
		createTestStudioProjectHostFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		StudioProjectTransfer,
		createElectronStudioProjectTransferFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		StudioProjectDirectories,
		createTestStudioProjectDirectoriesFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		StudioMcp,
		createTestStudioMcpFx(() => readTestRendererApiFn().studioMcp),
	),
	Layer.effect(
		StudioResourceFiles,
		Effect.gen(function* () {
			const repository = yield* createTestProjectRepositoryFx(
				() => readTestRendererApiFn().studio,
			);
			const replacements = yield* createTestStudioResourceReplacementFx(
				(file) => readTestRendererApiFn().file.readPathFn(file),
				repository.replaceResourceFx,
			);
			return yield* createTestStudioResourceFilesFx(
				() => readTestRendererApiFn(),
				replacements.replaceResourceFx,
			);
		}),
	),
);
const RendererPlatformCapabilitiesLayer = Layer.mergeAll(
	Layer.effect(
		DiagnosticsFiles,
		createElectronDiagnosticsFilesFx(() => readTestRendererApiFn().diagnostics),
	),
	Layer.effect(
		StudioProjectDirectoryHost,
		createElectronStudioProjectDirectoryHostFx(() => readTestRendererApiFn().studio),
	),
	Layer.effect(
		ApplicationDiagnostics,
		createTestApplicationDiagnosticsFx(() =>
			typeof window === "undefined" ? undefined : readTestRendererApiFn()?.diagnostics,
		),
	),
	Layer.effect(
		Clipboard,
		createElectronClipboardFx(() => readTestRendererApiFn().clipboard),
	),
	Layer.effect(
		CliInstallation,
		createElectronCliInstallationFx(() => readTestRendererApiFn().cli),
	),
	Layer.effect(
		ShellCompletionInstallation,
		createElectronShellCompletionInstallationFx(() => readTestRendererApiFn().cli.completion),
	),
	Layer.effect(
		ApplicationUserData,
		createElectronApplicationUserDataFx(() => readTestRendererApiFn().userData),
	),
);
const StudioPreferencesLayer = Layer.unwrap(
	createPreferencesFx({
		readFx: Effect.succeed(null),
		writeFx: () => Effect.void,
	}).pipe(
		Effect.map((preferences) =>
			Layer.mergeAll(
				Layer.succeed(GraphicsPreferences, preferences.graphicsPreferences),
				Layer.succeed(CursorSizePreferences, preferences.cursorSizePreferences),
			),
		),
	),
);
const RendererProcessCapabilitiesLayer = Layer.mergeAll(
	Layer.effect(
		RendererLifecycle,
		createRendererLifecycleFx(() => readTestRendererApiFn().lifecycle),
	),
);
const PreferencesLayer = Layer.mergeAll(
	Layer.effect(
		SoundPreferences,
		createTestSoundPreferencesFx(() => readTestRendererApiFn().sound),
	),
	Layer.effect(
		WindowModePreferences,
		createElectronWindowModePreferencesFx(() => readTestRendererApiFn().window),
	),
);
const StudioDesktopLayer = StudioCapabilitiesLayer.pipe(
	Layer.provideMerge(StudioSessionLayer),
	Layer.provideMerge(Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx)),
	Layer.provideMerge(RendererProcessCapabilitiesLayer),
	Layer.provideMerge(RendererPlatformCapabilitiesLayer),
	Layer.provideMerge(
		Layer.effect(
			ProjectResourceUrls,
			createHttpProjectResourceUrlsFx({
				baseUrl: "http://localhost/api",
			}),
		),
	),
	Layer.provide(RendererAtomRegistryLayer),
);
/** Callback service composition for higher-level tests; HTTP and Electron host admission have separate owning suites. */
export const TestRendererLayer = Layer.mergeAll(
	RendererAtomRegistryLayer,
	RendererProcessCapabilitiesLayer,
	RendererPlatformCapabilitiesLayer,
	StudioDesktopLayer,
	PreferencesLayer,
	StudioPreferencesLayer,
).pipe(Layer.provideMerge(TestEngineImageLayer));
