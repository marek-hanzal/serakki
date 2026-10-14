import { EditorProjectDirectoryHost } from "~/project-authoring/service/EditorProjectDirectoryHost";
import { createElectronEditorProjectDirectoryHostFx } from "~/project-authoring/fx/createElectronEditorProjectDirectoryHostFx";
import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { createElectronGameDirectorySelectionFx } from "~/game-catalog/fx/createElectronGameDirectorySelectionFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { EditorLayer } from "~/authoring-session/layer/EditorLayer";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { scheduleTask } from "@effect/atom-react";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import {
	EditorBuildRepository,
	type EditorBuildRepositoryService,
} from "~/editor-build/service/EditorBuildRepository";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import * as Atom from "effect/reactivity/Atom";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import type { InstalledGameEngineResource } from "~/installed-game/type/Game";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";

import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { createTestEditorProjectHostFx } from "~test/support/fx/createTestEditorProjectHostFx";
import { EditorProjectTransfer } from "~/project-authoring/service/EditorProjectTransfer";
import { createElectronEditorProjectTransferFx } from "~/project-authoring/fx/createElectronEditorProjectTransferFx";
import { EditorProjectDirectories } from "~/project-authoring/service/EditorProjectDirectories";
import { createTestEditorProjectDirectoriesFx } from "~test/support/fx/createTestEditorProjectDirectoriesFx";
import { EditorMcp, type EditorMcpService } from "~/authoring-mcp/service/EditorMcp";
import { createTestEditorMcpFx } from "~test/support/fx/createTestEditorMcpFx";
import {
	EditorResourceFiles,
	type EditorResourceFilesService,
} from "~/resource-authoring/service/EditorResourceFiles";
import { createTestEditorResourceFilesFx } from "~test/support/fx/createTestEditorResourceFilesFx";
import {
	EditorResourceOptimization,
	type EditorResourceOptimizationService,
} from "~/resource-authoring/service/EditorResourceOptimization";
import { createTestEditorResourceOptimizationFx } from "~test/support/fx/createTestEditorResourceOptimizationFx";
import {
	EditorBuildExport,
	type EditorBuildExportService,
} from "~/editor-build/service/EditorBuildExport";
import { createElectronEditorBuildExportFx } from "~/editor-build/fx/createElectronEditorBuildExportFx";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";

import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createTestSoundPreferencesFx } from "~test/support/fx/createTestSoundPreferencesFx";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { createTestCheatAvailabilityPreferencesFx } from "~test/support/fx/createTestCheatAvailabilityPreferencesFx";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { createTestAppearanceAccentPreferencesFx } from "~test/support/fx/createTestAppearanceAccentPreferencesFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";

import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createTestGameDirectoryStorageFx } from "~test/support/fx/createTestGameDirectoryStorageFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createTestGameSaveStorageFx } from "~test/support/fx/createTestGameSaveStorageFx";
import { InstalledGameFactory } from "~/installed-game/service/InstalledGameFactory";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { createTestLastPlayedPackageFx } from "~test/support/fx/createTestLastPlayedPackageFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createElectronClipboardFx } from "~/clipboard/fx/createElectronClipboardFx";
import { CliInstallation } from "~/cli-installation/service/CliInstallation";
import { createElectronCliInstallationFx } from "~/cli-installation/fx/createElectronCliInstallationFx";
import { ShellCompletionInstallation } from "~/cli-installation/service/ShellCompletionInstallation";
import { createElectronShellCompletionInstallationFx } from "~/cli-installation/fx/createElectronShellCompletionInstallationFx";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { createElectronApplicationUserDataFx } from "~/application-data/fx/createElectronApplicationUserDataFx";

export interface TestRendererRuntimeProps {
	readonly applicationDiagnostics?: ApplicationDiagnostics;
	readonly diagnosticsFiles?: DiagnosticsFiles;
	readonly gameDirectorySelection?: GameDirectorySelection;
	readonly lastPlayedPackage?: LastPlayedPackage;
	readonly gameIncidentStorage?: GameIncidentStorage;
	readonly clipboard?: Clipboard;
	readonly cliInstallation?: CliInstallation;
	readonly shellCompletionInstallation?: ShellCompletionInstallation;
	readonly applicationUserData?: ApplicationUserData;

	readonly directoryStorage?: GameDirectoryStorage;
	readonly gameSaveStorage?: GameSaveStorage;
	readonly directoryCatalog?: GameDirectoryCatalog;
	readonly rendererLifecycle?: RendererLifecycle;
	readonly soundPreferences?: SoundPreferences;
	readonly cheatAvailabilityPreferences?: CheatAvailabilityPreferences;
	readonly appearanceAccentPreferences?: AppearanceAccentPreferences;
	readonly windowModePreferences?: WindowModePreferences;
	readonly projectResourceUrls?: ProjectResourceUrls;
	readonly editorBoardGameResource?: EditorBoardGameResource;
	/** Null deliberately omits a capability; undefined retains the native test default. */
	readonly editorProjectHost?: EditorProjectHost.Service | null;
	readonly editorProjectTransfer?: EditorProjectTransfer.Service | null;
	readonly editorProjectDirectories?: EditorProjectDirectories.Service | null;
	readonly editorProjectDirectoryHost?: EditorProjectDirectoryHost;
	readonly editorMcp?: EditorMcpService | null;
	readonly editorResourceFiles?: EditorResourceFilesService | null;
	readonly editorResourceOptimization?: EditorResourceOptimizationService | null;
	readonly editorBuildExport?: EditorBuildExportService | null;
	readonly clearSaveFx?: Parameters<typeof GameEngineResourceLayer>[0]["clearSaveFx"];
	readonly createResourceFx: (
		packageId: string,
	) => Effect.Effect<InstalledGameEngineResource, unknown>;
	readonly editorBuildRepository?: EditorBuildRepositoryService | null;
	readonly editorProjectRepository?: ProjectRepositoryService;
}

const unavailableEditorProjectRepositoryFx = (operation: ProjectRepositoryOperation) =>
	Effect.fail(
		new ProjectRepositoryError({
			operation,
			message: "This test did not provide an editor project repository.",
		}),
	);

/** Fail-fast default for tests which do not exercise editor persistence. */
export const UnavailableEditorProjectRepository: ProjectRepositoryService = {
	...UnusedEditorProjectRepository,
	awaitIdleFx: Effect.void,
	createProjectFx: () => unavailableEditorProjectRepositoryFx("create-project"),
	listProjectsFx: unavailableEditorProjectRepositoryFx("list-projects"),
	readProjectFx: () => unavailableEditorProjectRepositoryFx("read-project"),
	replaceConfigFx: () => unavailableEditorProjectRepositoryFx("replace-config"),
	replaceResourceFx: () => unavailableEditorProjectRepositoryFx("replace-resource"),
	deleteItemFx: () => unavailableEditorProjectRepositoryFx("delete-item"),
	upsertItemFx: () => unavailableEditorProjectRepositoryFx("upsert-item"),
};

const UnavailableEditorBuildRepository: EditorBuildRepositoryService = {
	buildProjectFx: () => Effect.die("This test did not provide an Editor Build repository."),
	saveBuildVersionFx: () => Effect.die("This test did not provide an Editor Build repository."),
};

/** Creates one isolated renderer runtime with fresh Atom and Game lifecycle authorities. */
export const createTestRendererRuntime = ({
	editorProjectDirectoryHost = Effect.runSync(
		createElectronEditorProjectDirectoryHostFx(() => readTestRendererApiFn().editor),
	),
	diagnosticsFiles = Effect.runSync(
		createElectronDiagnosticsFilesFx(() => readTestRendererApiFn().diagnostics),
	),
	gameDirectorySelection = Effect.runSync(
		createElectronGameDirectorySelectionFx(() =>
			readTestRendererApiFn().directory.selectImportFileFn(),
		),
	),
	applicationDiagnostics = Effect.runSync(
		createTestApplicationDiagnosticsFx(() =>
			typeof window === "undefined" ? undefined : readTestRendererApiFn()?.diagnostics,
		),
	),
	lastPlayedPackage = Effect.runSync(
		createTestLastPlayedPackageFx(() => readTestRendererApiFn().launcher),
	),
	gameIncidentStorage = Effect.runSync(
		createTestGameIncidentStorageFx(() =>
			typeof window === "undefined" ? undefined : readTestRendererApiFn()?.incident,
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

	directoryStorage = Effect.runSync(
		createTestGameDirectoryStorageFx(() => readTestRendererApiFn().directory),
	),
	gameSaveStorage = Effect.runSync(
		createTestGameSaveStorageFx(() => readTestRendererApiFn().save),
	),
	clearSaveFx = () => Effect.void,
	createResourceFx,
	editorProjectHost = Effect.runSync(
		createTestEditorProjectHostFx(() => readTestRendererApiFn().editor),
	),
	editorProjectTransfer = Effect.runSync(
		createElectronEditorProjectTransferFx(() => readTestRendererApiFn().editor),
	),
	editorProjectDirectories = Effect.runSync(
		createTestEditorProjectDirectoriesFx(() => readTestRendererApiFn().editor),
	),
	editorMcp = Effect.runSync(createTestEditorMcpFx(() => readTestRendererApiFn().editorMcp)),
	editorResourceFiles = Effect.runSync(
		createTestEditorResourceFilesFx(() => readTestRendererApiFn()),
	),
	editorResourceOptimization,
	editorBuildExport = Effect.runSync(
		createElectronEditorBuildExportFx(() => readTestRendererApiFn().editor),
	),
	editorBuildRepository = UnavailableEditorBuildRepository,
	editorProjectRepository = UnavailableEditorProjectRepository,
	projectResourceUrls = Effect.runSync(
		createHttpProjectResourceUrlsFx({
			baseUrl: "http://localhost/api",
		}),
	),
	editorBoardGameResource,
	directoryCatalog,
	rendererLifecycle,
	soundPreferences = Effect.runSync(
		createTestSoundPreferencesFx(() => readTestRendererApiFn().sound),
	),
	cheatAvailabilityPreferences = Effect.runSync(
		createTestCheatAvailabilityPreferencesFx(() => readTestRendererApiFn().cheats),
	),
	appearanceAccentPreferences = Effect.runSync(
		createTestAppearanceAccentPreferencesFx(() => readTestRendererApiFn().appearance),
	),
	windowModePreferences = Effect.runSync(
		createElectronWindowModePreferencesFx(() => readTestRendererApiFn().window),
	),
}: TestRendererRuntimeProps) => {
	const atomRegistry = AtomRegistry.make({
		scheduleTask,
	});
	const editorCoreLayer = (
		editorBoardGameResource === undefined
			? EditorLayer
			: Layer.mergeAll(
					Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
					Layer.effect(
						EditorBoardGameResource,
						Effect.acquireRelease(
							Effect.succeed(editorBoardGameResource).pipe(
								Effect.tap((owner) =>
									Atom.set(EditorBoardGameResourceOwnerAtom, owner),
								),
							),
							(owner) =>
								owner.shutdownFx.pipe(
									Effect.catchCause((cause) => Effect.die(cause)),
									Effect.ensuring(
										Atom.set(EditorBoardGameResourceOwnerAtom, undefined),
									),
								),
						),
					),
					Layer.effect(
						EditorUnsavedChanges,
						Effect.acquireRelease(
							createEditorUnsavedChangesOwnerFx().pipe(
								Effect.tap((owner) =>
									Atom.set(EditorUnsavedChangesOwnerAtom, owner),
								),
							),
							() => Atom.set(EditorUnsavedChangesOwnerAtom, undefined),
						),
					),
				)
	).pipe(
		Layer.provide(
			Layer.mergeAll(
				Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry),
				Layer.succeed(ApplicationDiagnostics, applicationDiagnostics),
				Layer.succeed(ProjectResourceUrls, projectResourceUrls),
			),
		),
	);
	const rendererRuntime = ManagedRuntime.make(
		Layer.mergeAll(
			Layer.succeed(EditorProjectDirectoryHost, editorProjectDirectoryHost),
			Layer.succeed(DiagnosticsFiles, diagnosticsFiles),
			Layer.succeed(GameDirectorySelection, gameDirectorySelection),
			Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry),
			Layer.succeed(ApplicationDiagnostics, applicationDiagnostics),
			Layer.succeed(LastPlayedPackage, lastPlayedPackage),
			Layer.succeed(GameIncidentStorage, gameIncidentStorage),
			Layer.succeed(Clipboard, clipboard),
			Layer.succeed(CliInstallation, cliInstallation),
			Layer.succeed(ShellCompletionInstallation, shellCompletionInstallation),
			Layer.succeed(ApplicationUserData, applicationUserData),

			Layer.succeed(GameDirectoryStorage, directoryStorage),
			Layer.succeed(GameSaveStorage, gameSaveStorage),
			Layer.succeed(InstalledGameFactory, {
				createFx: () =>
					Effect.die("This fixture supplies exact installed resources directly."),
			}),
			Layer.effect(
				GameDirectoryCatalog,
				(directoryCatalog === undefined
					? createGameDirectoryCatalogFx().pipe(
							Effect.provideService(GameDirectoryStorage, directoryStorage),
						)
					: Effect.succeed(directoryCatalog)
				).pipe(Effect.tap((owner) => Atom.set(GameDirectoryCatalogOwnerAtom, owner))),
			).pipe(Layer.provide(Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry))),
			Layer.effect(
				RendererLifecycle,
				(rendererLifecycle === undefined
					? createRendererLifecycleFx(() => readTestRendererApiFn().lifecycle)
					: Effect.succeed(rendererLifecycle)
				).pipe(Effect.tap((owner) => Atom.set(RendererLifecycleOwnerAtom, owner))),
			).pipe(Layer.provide(Layer.succeed(AtomRegistry.AtomRegistry, atomRegistry))),
			Layer.succeed(SoundPreferences, soundPreferences),
			Layer.succeed(CheatAvailabilityPreferences, cheatAvailabilityPreferences),
			Layer.succeed(AppearanceAccentPreferences, appearanceAccentPreferences),
			Layer.succeed(WindowModePreferences, windowModePreferences),
			editorBuildRepository === null
				? Layer.empty
				: Layer.succeed(EditorBuildRepository, editorBuildRepository),
			editorProjectHost === null
				? Layer.empty
				: Layer.succeed(EditorProjectHost, editorProjectHost),
			editorProjectTransfer === null
				? Layer.empty
				: Layer.succeed(EditorProjectTransfer, editorProjectTransfer),
			editorProjectDirectories === null
				? Layer.empty
				: Layer.succeed(EditorProjectDirectories, editorProjectDirectories),
			editorMcp === null ? Layer.empty : Layer.succeed(EditorMcp, editorMcp),
			editorResourceFiles === null
				? Layer.empty
				: Layer.succeed(EditorResourceFiles, {
						...editorResourceFiles,
						replaceResourceFx:
							editorResourceFiles.replaceResourceFx ??
							(({ projectId, expectedRevision, resourceUid, title, type, file }) =>
								editorProjectRepository.replaceResourceFx({
									projectId,
									expectedRevision,
									resourceUid,
									resource: {
										uid: resourceUid,
										title,
										type,
										path: readTestRendererApiFn().file.readPathFn(file),
										size: file.size,
									},
								})),
					}),
			editorResourceOptimization === null
				? Layer.empty
				: Layer.effect(
						EditorResourceOptimization,
						editorResourceOptimization === undefined
							? createTestEditorResourceOptimizationFx(
									() => readTestRendererApiFn().editor,
								)
							: Effect.succeed(editorResourceOptimization),
					).pipe(Layer.provide(editorCoreLayer)),
			editorBuildExport === null
				? Layer.empty
				: Layer.succeed(EditorBuildExport, editorBuildExport),
			Layer.succeed(ProjectRepository, editorProjectRepository),
			Layer.succeed(ProjectResourceUrls, projectResourceUrls),
			editorCoreLayer,
			GameEngineResourceLayer({
				clearSaveFx,
				createResourceFx,
			}),
		),
	);
	return {
		atomRegistry,
		rendererRuntime,
	};
};

/** Creates and adopts one exact active Game through the public scoped service contract. */
export const adoptTestGameEngineResourceFx = Effect.fn("adoptTestGameEngineResourceFx")(
	(packageId: string) =>
		Effect.scoped(
			Effect.gen(function* () {
				const service = yield* GameEngineResourceFx;
				const lease = yield* service.acquireLeaseFx({
					packageId,
				});
				return yield* service.adoptLeaseFx(lease);
			}),
		),
);
