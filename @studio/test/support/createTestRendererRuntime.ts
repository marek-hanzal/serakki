import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";
import { StudioProjectDirectoryHost } from "~studio/project-authoring/service/StudioProjectDirectoryHost";
import { createElectronStudioProjectDirectoryHostFx } from "~studio/project-authoring/fx/createElectronStudioProjectDirectoryHostFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { scheduleTask } from "@effect/atom-react";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioBuildRepository } from "~studio/studio-build/service/StudioBuildRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import * as Atom from "effect/reactivity/Atom";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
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
import { createTestStudioResourceReplacementFx } from "~test/support/fx/createTestStudioResourceReplacementFx";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createTestSoundPreferencesFx } from "~test/support/fx/createTestSoundPreferencesFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";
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
export interface TestRendererRuntimeProps {
	readonly applicationDiagnostics?: ApplicationDiagnostics;
	readonly diagnosticsFiles?: DiagnosticsFiles;
	readonly clipboard?: Clipboard;
	readonly cliInstallation?: CliInstallation;
	readonly shellCompletionInstallation?: ShellCompletionInstallation;
	readonly applicationUserData?: ApplicationUserData;
	readonly rendererLifecycle?: RendererLifecycle;
	readonly soundPreferences?: SoundPreferences;
	readonly graphicsPreferences?: GraphicsPreferences;
	readonly windowModePreferences?: WindowModePreferences;
	readonly projectResourceUrls?: ProjectResourceUrls;
	readonly studioBoardGameResource?: StudioBoardGameResource;
	/** Null deliberately omits a capability; undefined retains the native test default. */
	readonly studioProjectHost?: StudioProjectHost.Service | null;
	readonly studioProjectTransfer?: StudioProjectTransfer.Service | null;
	readonly studioProjectDirectories?: StudioProjectDirectories.Service | null;
	readonly studioProjectDirectoryHost?: StudioProjectDirectoryHost;
	readonly studioMcp?: StudioMcp.Service | null;
	readonly studioResourceFiles?: StudioResourceFiles.Service | null;
	readonly studioBuildRepository?: StudioBuildRepository.Service | null;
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
/** Creates one isolated renderer runtime with fresh Atom and Studio lifecycle authorities. */
export const createTestRendererRuntime = ({
	studioProjectDirectoryHost = Effect.runSync(
		createElectronStudioProjectDirectoryHostFx(() => readTestRendererApiFn().studio),
	),
	diagnosticsFiles = Effect.runSync(
		createElectronDiagnosticsFilesFx(() => readTestRendererApiFn().diagnostics),
	),
	applicationDiagnostics = Effect.runSync(
		createTestApplicationDiagnosticsFx(() =>
			typeof window === "undefined" ? undefined : readTestRendererApiFn()?.diagnostics,
		),
	),
	clipboard = Effect.runSync(createElectronClipboardFx(() => readTestRendererApiFn().clipboard)),
	cliInstallation = Effect.runSync(
		createElectronCliInstallationFx(() => readTestRendererApiFn().cli),
	),
	shellCompletionInstallation = Effect.runSync(
		createElectronShellCompletionInstallationFx(() => readTestRendererApiFn().cli.completion),
	),
	applicationUserData = Effect.runSync(
		createElectronApplicationUserDataFx(() => readTestRendererApiFn().userData),
	),
	studioProjectHost = Effect.runSync(
		createTestStudioProjectHostFx(() => readTestRendererApiFn().studio),
	),
	studioProjectTransfer = Effect.runSync(
		createElectronStudioProjectTransferFx(() => readTestRendererApiFn().studio),
	),
	studioProjectDirectories = Effect.runSync(
		createTestStudioProjectDirectoriesFx(() => readTestRendererApiFn().studio),
	),
	studioMcp = Effect.runSync(createTestStudioMcpFx(() => readTestRendererApiFn().studioMcp)),
	studioResourceFiles,
	studioBuildRepository = UnavailableStudioBuildRepository,
	studioProjectRepository = UnavailableStudioProjectRepository,
	projectResourceUrls = Effect.runSync(
		createHttpProjectResourceUrlsFx({
			baseUrl: "http://localhost/api",
		}),
	),
	studioBoardGameResource,
	rendererLifecycle,
	soundPreferences = Effect.runSync(
		createTestSoundPreferencesFx(() => readTestRendererApiFn().sound),
	),
	graphicsPreferences = {
		readFx: Effect.succeed(defaultGraphicsSettings),
		writeFx: () => Effect.void,
	},
	windowModePreferences = Effect.runSync(
		createElectronWindowModePreferencesFx(() => readTestRendererApiFn().window),
	),
}: TestRendererRuntimeProps) => {
	const resourceFiles =
		studioResourceFiles === undefined
			? Effect.runSync(
					Effect.gen(function* () {
						const replacements = yield* createTestStudioResourceReplacementFx(
							(file) => readTestRendererApiFn().file.readPathFn(file),
							studioProjectRepository.replaceResourceFx,
						);
						return yield* createTestStudioResourceFilesFx(
							() => readTestRendererApiFn(),
							replacements.replaceResourceFx,
						);
					}),
				)
			: studioResourceFiles;
	const atomRegistry = AtomRegistry.make({
		scheduleTask,
	});
	const lifecycleLayer = Layer.effect(
		RendererLifecycle,
		(rendererLifecycle === undefined
			? createRendererLifecycleFx(() => readTestRendererApiFn().lifecycle)
			: Effect.succeed(rendererLifecycle)
		).pipe(Effect.tap((owner) => Atom.set(RendererLifecycleOwnerAtom, owner))),
	).pipe(Layer.provide(Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry)));
	const studioCoreLayer = (
		studioBoardGameResource === undefined
			? Layer.mergeAll(
					Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
					StudioSessionLayer,
				)
			: Layer.mergeAll(
					Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
					Layer.effect(
						StudioBoardGameResource,
						Effect.acquireRelease(
							Effect.succeed(studioBoardGameResource).pipe(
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
				)
	).pipe(
		Layer.provide(
			Layer.mergeAll(
				Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry),
				Layer.succeed(ApplicationDiagnostics, applicationDiagnostics),
				Layer.succeed(ProjectResourceUrls, projectResourceUrls),
				lifecycleLayer,
			),
		),
	);
	const rendererRuntime = ManagedRuntime.make(
		Layer.mergeAll(
			Layer.succeed(StudioProjectDirectoryHost, studioProjectDirectoryHost),
			Layer.succeed(DiagnosticsFiles, diagnosticsFiles),
			Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry),
			Layer.succeed(ApplicationDiagnostics, applicationDiagnostics),
			Layer.succeed(Clipboard, clipboard),
			Layer.succeed(CliInstallation, cliInstallation),
			Layer.succeed(ShellCompletionInstallation, shellCompletionInstallation),
			Layer.succeed(ApplicationUserData, applicationUserData),
			lifecycleLayer,
			Layer.succeed(SoundPreferences, soundPreferences),
			Layer.succeed(GraphicsPreferences, graphicsPreferences),
			Layer.succeed(WindowModePreferences, windowModePreferences),
			studioBuildRepository === null
				? Layer.empty
				: Layer.succeed(StudioBuildRepository, studioBuildRepository),
			studioProjectHost === null
				? Layer.empty
				: Layer.succeed(StudioProjectHost, studioProjectHost),
			studioProjectTransfer === null
				? Layer.empty
				: Layer.succeed(StudioProjectTransfer, studioProjectTransfer),
			studioProjectDirectories === null
				? Layer.empty
				: Layer.succeed(StudioProjectDirectories, studioProjectDirectories),
			studioMcp === null ? Layer.empty : Layer.succeed(StudioMcp, studioMcp),
			resourceFiles === null
				? Layer.empty
				: Layer.succeed(StudioResourceFiles, resourceFiles),
			Layer.succeed(ProjectRepository, studioProjectRepository),
			Layer.succeed(ProjectResourceUrls, projectResourceUrls),
			studioCoreLayer,
		),
	);
	return {
		atomRegistry,
		rendererRuntime,
	};
};
