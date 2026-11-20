// long-file: 318 lines; one renderer service composition behind both the process-global test Layer and isolated test runtimes, with their bridge-backed and fail-fast defaults.
import { scheduleTask } from "@effect/atom-react";
import { Effect, Fiber, Layer, ManagedRuntime, type Scope } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { match } from "ts-pattern";
import { vi } from "vitest";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { createGameWorkerClientFx as GameWorkerClientFactory } from "~/game-worker/fx/createGameWorkerClientFx";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronApplicationUserDataFx } from "~studio/application-data/fx/createElectronApplicationUserDataFx";
import { ApplicationUserData } from "~studio/application-data/service/ApplicationUserData";
import { createPreferencesFx } from "~studio/application-settings/fx/createPreferencesFx";
import { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { Clipboard } from "~studio/clipboard/service/Clipboard";
import { createElectronClipboardFx } from "~studio/clipboard/fx/createElectronClipboardFx";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { createElectronStudioProjectDirectoryHostFx } from "~studio/project-authoring/fx/createElectronStudioProjectDirectoryHostFx";
import { createElectronStudioProjectTransferFx } from "~studio/project-authoring/fx/createElectronStudioProjectTransferFx";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { StudioProjectDirectories } from "~studio/project-authoring/service/StudioProjectDirectories";
import { StudioProjectDirectoryHost } from "~studio/project-authoring/service/StudioProjectDirectoryHost";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { StudioProjectTransfer } from "~studio/project-authoring/service/StudioProjectTransfer";
import type { ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createTestProjectRepositoryFx } from "~test/support/fx/createTestProjectRepositoryFx";
import { createTestSoundPreferencesFx } from "~test/support/fx/createTestSoundPreferencesFx";
import { createTestStudioBuildRepositoryFx } from "~test/support/fx/createTestStudioBuildRepositoryFx";
import { createTestStudioMcpFx } from "~test/support/fx/createTestStudioMcpFx";
import { createTestStudioProjectDirectoriesFx } from "~test/support/fx/createTestStudioProjectDirectoriesFx";
import { createTestStudioProjectHostFx } from "~test/support/fx/createTestStudioProjectHostFx";
import { createTestStudioResourceFilesFx } from "~test/support/fx/createTestStudioResourceFilesFx";
import { createTestStudioResourceReplacementFx } from "~test/support/fx/createTestStudioResourceReplacementFx";
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";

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

/** Overrides for an isolated runtime; undefined keeps the native-bridge default and null omits resource files. */
interface TestRendererRuntimeProps {
	readonly studioBoardGameResource?: StudioBoardGameResource;
	readonly studioResourceFiles?: StudioResourceFiles.Service | null;
	readonly studioProjectRepository?: ProjectRepository.Service;
}

const unavailableStudioProjectRepositoryFx = (operation: ProjectRepositoryOperation) =>
	Effect.fail(
		new ProjectRepositoryError({
			operation,
			message: "This test did not provide a Studio project repository.",
		}),
	);
/** Fail-fast default for tests which do not exercise Studio persistence. */
export const UnavailableStudioProjectRepository: ProjectRepository.Service = {
	...UnusedStudioProjectRepository,
	awaitIdleFx: Effect.void,
	awaitProjectIdleFx: () => Effect.void,
	createProjectFx: () => unavailableStudioProjectRepositoryFx("create-project"),
	listProjectsFx: unavailableStudioProjectRepositoryFx("list-projects"),
	readProjectFx: () => unavailableStudioProjectRepositoryFx("read-project"),
	replaceConfigFx: () => unavailableStudioProjectRepositoryFx("replace-config"),
	replaceResourceFx: () => unavailableStudioProjectRepositoryFx("replace-resource"),
	deleteItemFx: () => unavailableStudioProjectRepositoryFx("delete-item"),
	upsertItemFx: () => unavailableStudioProjectRepositoryFx("upsert-item"),
};
const UnavailableStudioBuildRepository: StudioBuildRepository.Service = {
	buildProjectFx: () => Effect.die("This test did not provide a Studio Build repository."),
	saveBuildVersionFx: () => Effect.die("This test did not provide a Studio Build repository."),
};

/** Composes the renderer service set over one Atom registry; native groups resolve at invocation. */
const rendererServicesLayerFn = (
	atomRegistry: AtomRegistry.AtomRegistry,
	props: TestRendererRuntimeProps & {
		readonly studioBuildRepository?: StudioBuildRepository.Service;
		readonly graphicsPreferences?: GraphicsPreferences;
	},
) => {
	const platformLayer = Layer.mergeAll(
		Layer.effect(
			RendererLifecycle,
			createRendererLifecycleFx(() => readTestRendererApiFn().lifecycle).pipe(
				Effect.tap((owner) => Atom.set(RendererLifecycleOwnerAtom, owner)),
			),
		),
		Layer.effect(
			StudioProjectDirectoryHost,
			createElectronStudioProjectDirectoryHostFx(() => readTestRendererApiFn().studio),
		),
		Layer.effect(
			DiagnosticsFiles,
			createElectronDiagnosticsFilesFx(() => readTestRendererApiFn().diagnostics),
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
			ApplicationUserData,
			createElectronApplicationUserDataFx(() => readTestRendererApiFn().userData),
		),
		Layer.effect(
			SoundPreferences,
			createTestSoundPreferencesFx(() => readTestRendererApiFn().sound),
		),
		props.graphicsPreferences === undefined
			? Layer.unwrap(
					createPreferencesFx({
						readFx: Effect.succeed(null),
						writeFx: () => Effect.void,
					}).pipe(
						Effect.map((preferences) =>
							Layer.mergeAll(
								Layer.succeed(GraphicsPreferences, preferences.graphicsPreferences),
								Layer.succeed(
									CursorSizePreferences,
									preferences.cursorSizePreferences,
								),
							),
						),
					),
				)
			: Layer.succeed(GraphicsPreferences, props.graphicsPreferences),
		Layer.effect(
			WindowModePreferences,
			createElectronWindowModePreferencesFx(() => readTestRendererApiFn().window),
		),
		Layer.effect(
			ProjectResourceUrls,
			createHttpProjectResourceUrlsFx({
				baseUrl: "http://localhost/api",
			}),
		),
	).pipe(Layer.provideMerge(Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry)));
	const resourceFilesLayer = match(props.studioResourceFiles)
		.with(undefined, () =>
			Layer.effect(
				StudioResourceFiles,
				Effect.gen(function* () {
					const repository = yield* ProjectRepository;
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
		)
		.with(null, () => Layer.empty)
		.otherwise((service) => Layer.succeed(StudioResourceFiles, service));
	const studioSessionLayer =
		props.studioBoardGameResource === undefined
			? StudioSessionLayer
			: Layer.mergeAll(
					Layer.effect(
						StudioBoardGameResource,
						Effect.acquireRelease(
							Effect.succeed(props.studioBoardGameResource).pipe(
								Effect.tap((owner) =>
									Atom.set(StudioBoardGameResourceOwnerAtom, owner),
								),
							),
							(owner) =>
								owner.shutdownFx.pipe(
									Effect.catchCause((cause) => Effect.die(cause)),
									Effect.ensuring(
										Atom.set(StudioBoardGameResourceOwnerAtom, undefined),
									),
								),
						),
					),
					Layer.effect(
						StudioUnsavedChanges,
						Effect.acquireRelease(
							createStudioUnsavedChangesOwnerFx().pipe(
								Effect.tap((owner) =>
									Atom.set(StudioUnsavedChangesOwnerAtom, owner),
								),
							),
							() => Atom.set(StudioUnsavedChangesOwnerAtom, undefined),
						),
					),
				);
	return Layer.mergeAll(
		props.studioBuildRepository === undefined
			? Layer.effect(
					StudioBuildRepository,
					createTestStudioBuildRepositoryFx(() => readTestRendererApiFn().studio),
				)
			: Layer.succeed(StudioBuildRepository, props.studioBuildRepository),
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
		resourceFilesLayer,
		studioSessionLayer,
	).pipe(
		Layer.provideMerge(
			props.studioProjectRepository === undefined
				? Layer.effect(
						ProjectRepository,
						createTestProjectRepositoryFx(() => readTestRendererApiFn().studio),
					)
				: Layer.succeed(ProjectRepository, props.studioProjectRepository),
		),
		Layer.provideMerge(Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx)),
		Layer.provideMerge(platformLayer),
	);
};

/** Process-global composition for React tests: native-bridge services, the shared Atom registry and one real engine image. */
export const TestRendererLayer = rendererServicesLayerFn(RendererAtomRegistry, {}).pipe(
	Layer.provideMerge(TestEngineImageLayer),
);

/** Creates one isolated renderer runtime with fresh Atom and Studio lifecycle authorities and fail-fast persistence and Build. */
export const createTestRendererRuntime = (props: TestRendererRuntimeProps) => {
	const atomRegistry = AtomRegistry.make({
		scheduleTask,
	});
	return {
		atomRegistry,
		rendererRuntime: ManagedRuntime.make(
			rendererServicesLayerFn(atomRegistry, {
				studioProjectRepository: UnavailableStudioProjectRepository,
				studioBuildRepository: UnavailableStudioBuildRepository,
				graphicsPreferences: {
					readFx: Effect.succeed(defaultGraphicsSettings),
					writeFx: () => Effect.void,
				},
				...props,
			}),
		),
	};
};
