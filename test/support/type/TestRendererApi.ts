import type { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";
import type { EditorMcpRequestSchema } from "~/authoring-mcp/schema/EditorMcpRequestSchema";
import type { EditorMcpResultSchema } from "~/authoring-mcp/schema/EditorMcpResultSchema";
import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import type { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import type { InstallationStatus } from "~electron/contract/cli/InstallationStatus";
import type { CompletionStatus } from "~electron/contract/cli/CompletionStatus";
import type { LastPackageIdSchema } from "~/installed-game/schema/LastPackageIdSchema";
import type { readPreferredLanguagesFn } from "~electron/contract/localization/readPreferredLanguagesFn";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import type { EditorSourceExportSchema } from "~/project-authoring/schema/EditorSourceExportSchema";
import type { EditorMcpCommandResultSchema } from "~/authoring-mcp/schema/EditorMcpCommandResultSchema";
import type { EditorMcpCommandSchema } from "~/authoring-mcp/schema/EditorMcpCommandSchema";
import type { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import type { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import type { SoundSettings } from "~/application-settings/type/SoundSettings";
import type { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";

/** Synthetic callbacks for isolated product scenarios; production transport has owning HTTP suites. */
export namespace TestRendererApi {
	export interface GameDirectoryFile {
		readonly packageId: string;
		readonly filename: string;
		readonly contentHash: string;
		readonly title: string;
		readonly runtime: GameRuntimeEnumSchema.Type;
		readonly iconUrl?: string;
		readonly version: string;
		readonly serakki: string;
		readonly projectRevision: number;
		readonly source: "bundled" | "user";
		/** Host designation of the fixed bundled default directory slot, inherited by its user override. */
		readonly isDefault?: boolean;
		readonly overridesBundled: boolean;
	}

	export interface GameDirectoryLoadedFile extends GameDirectoryFile {
		readonly resourceSessionId?: string;
		readonly config: unknown;
		readonly resources: ReadonlyArray<{
			readonly uid: string;
			readonly type: "artwork" | "image" | "music" | "sfx";
			readonly url: string;
		}>;
	}

	export interface GameDirectoryEditorBuildInstall {
		readonly packageId: string;
		readonly expectedRevision: number;
		readonly contentHash: string;
	}

	export type SaveSlot = "current" | "manual" | "5-min" | "30-min" | "4-hour";
	/** Plain preload transport; persistence owns validation and rotation policy. */
	export interface SaveSlotInfo {
		readonly slot: SaveSlot;
		readonly savedAt: number | null;
	}
	export interface SaveKey {
		readonly packageId: string;
	}

	export interface Api {
		readonly file: {
			readonly readPathFn: (file: File) => string;
		};
		readonly directory: {
			readonly listFn: () => Promise<ReadonlyArray<GameDirectoryFile>>;
			readonly readFn: (packageId: string) => Promise<ReadonlyArray<GameDirectoryLoadedFile>>;
			readonly releaseResourcesFn: (sessionIds: ReadonlyArray<string>) => Promise<void>;
			readonly selectImportFileFn: () => Promise<string | null>;
			readonly importFn: (sourcePath: string) => Promise<GameDirectoryFile>;
			readonly installEditorBuildFn: (
				record: GameDirectoryEditorBuildInstall,
			) => Promise<GameDirectoryFile>;
			readonly removeFn: (packageId: string) => Promise<void>;
		};
		readonly appearance: {
			readonly readAccentFn: () => Promise<AppearanceAccentSchema.Type>;
			readonly writeAccentFn: (accent: AppearanceAccentSchema.Type) => Promise<void>;
		};
		readonly cheats: {
			readonly readAvailableFn: () => Promise<CheatAvailabilitySchema.Type>;
			readonly writeAvailableFn: (available: CheatAvailabilitySchema.Type) => Promise<void>;
		};
		readonly sound: {
			readonly readFn: () => Promise<SoundSettings>;
			readonly writeFn: (
				channel: SoundChannelSchema.Type,
				volume: SoundVolumeSchema.Type,
			) => Promise<void>;
		};
		readonly clipboard: {
			readonly writeTextFn: (text: string) => Promise<void>;
		};
		readonly cli: {
			readonly statusFn: () => Promise<InstallationStatus>;
			readonly installFn: () => Promise<InstallationStatus>;
			readonly replaceFn: () => Promise<InstallationStatus>;
			readonly uninstallFn: () => Promise<InstallationStatus>;
			readonly completion: {
				readonly statusFn: () => Promise<CompletionStatus>;
				readonly installFn: () => Promise<CompletionStatus>;
				readonly replaceFn: () => Promise<CompletionStatus>;
				readonly uninstallFn: () => Promise<CompletionStatus>;
			};
		};
		readonly launcher: {
			readonly readLastPackageIdFn: () => Promise<LastPackageIdSchema.Type | null>;
			readonly writeLastPackageIdFn: (packageId: LastPackageIdSchema.Type) => Promise<void>;
		};
		readonly localization: {
			readonly readPreferredLanguagesFn: readPreferredLanguagesFn;
		};
		readonly editor: {
			readonly statusFn: () => Promise<TestEditorProjectTransport.ServiceStatus>;
			readonly awaitIdleFn: () => Promise<EditorProjectTransport.Result<void>>;
			readonly saveBuildVersionFn: (
				request: TestEditorProjectTransport.SaveBuildVersionRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.BuildVersion>>;
			readonly buildProjectFn: (
				request: TestEditorProjectTransport.BuildRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Build>>;
			readonly saveProjectBuildFn: (
				request: EditorProjectTransport.ReadBuildRequest,
			) => Promise<EditorProjectTransport.Result<boolean>>;
			readonly createProjectFn: (
				projectId: string,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Project>>;
			readonly deleteProjectFn: (
				projectId: string,
			) => Promise<EditorProjectTransport.Result<void>>;
			readonly deleteItemFn: (
				request: TestEditorProjectTransport.DeleteItemRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Commit>>;
			readonly saveResourceMetadataFn: (
				request: TestEditorProjectTransport.SaveResourceMetadataRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Project>>;
			readonly deleteResourceFn: (
				request: TestEditorProjectTransport.DeleteResourceRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Project>>;
			readonly importJsonDirectoryFn: () => Promise<
				EditorProjectTransport.Result<ProjectDescriptorSchema.Type | null>
			>;
			readonly importResourcesFn: (
				request: EditorProjectTransport.ImportResourcesRequest,
			) => Promise<
				EditorProjectTransport.Result<TestEditorProjectTransport.ImportResourcesResult>
			>;
			readonly exportJsonDirectoryFn: (
				projectId: string,
			) => Promise<EditorProjectTransport.Result<EditorSourceExportSchema.Type | null>>;
			readonly listProjectsFn: () => Promise<
				EditorProjectTransport.Result<
					ReadonlyArray<TestEditorProjectTransport.ProjectCandidate>
				>
			>;
			readonly dismissInvalidProjectFn: (
				root: string,
			) => Promise<EditorProjectTransport.Result<void>>;
			readonly openProjectDirectoryFn: (
				root: string,
			) => Promise<EditorProjectTransport.Result<void>>;
			readonly readProjectFn: (
				projectId: string,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Project | null>>;
			readonly refreshProjectFn: (
				request: TestEditorProjectTransport.RefreshProjectRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Project>>;
			readonly onProjectChangedFn: (listenerFn: (projectId: string) => void) => () => void;
			readonly optimizeResourcesFn: (
				request: TestEditorProjectTransport.OptimizeResourcesRequest,
			) => Promise<
				EditorProjectTransport.Result<TestEditorProjectTransport.OptimizeResourcesResult>
			>;
			readonly onOptimizeResourcesProgressFn: (
				listenerFn: (progress: EditorProjectTransport.OptimizeResourcesProgress) => void,
			) => () => void;
			readonly replaceConfigFn: (
				request: TestEditorProjectTransport.ReplaceConfigRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Commit>>;
			readonly replaceResourceFn: (
				request: TestEditorProjectTransport.ReplaceResourceRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Project>>;
			readonly upsertItemFn: (
				request: TestEditorProjectTransport.UpsertItemRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Commit>>;
			readonly listNotesFn: (
				projectId: string,
			) => Promise<
				EditorProjectTransport.Result<ReadonlyArray<TestEditorProjectTransport.Note>>
			>;
			readonly createNoteFn: (
				request: TestEditorProjectTransport.CreateNoteRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Note>>;
			readonly updateNoteFn: (
				request: TestEditorProjectTransport.UpdateNoteRequest,
			) => Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Note>>;
			readonly deleteNoteFn: (
				request: TestEditorProjectTransport.DeleteNoteRequest,
			) => Promise<EditorProjectTransport.Result<void>>;
		};
		readonly editorMcp: {
			readonly readOverviewFn: () => Promise<EditorMcpOverviewSchema.Type>;
			readonly configureFn: (
				configuration: EditorMcpConfigurationSchema.Type,
			) => Promise<EditorMcpOverviewSchema.Type>;
			readonly commandFn: (
				command: EditorMcpCommandSchema.Type,
			) => Promise<EditorMcpCommandResultSchema.Type>;
			readonly onOverviewChangedFn: (
				listenerFn: (overview: EditorMcpOverviewSchema.Type) => void,
			) => () => void;
			readonly setProjectContextFn: (projectId: string) => Promise<void>;
			readonly clearProjectContextFn: (projectId: string) => Promise<void>;
			readonly onRequestFn: (
				listenerFn: (request: EditorMcpRequestSchema.Type) => void,
			) => () => void;
			readonly respondRequestFn: (response: {
				readonly id: string;
				readonly result?: EditorMcpResultSchema.Type;
			}) => void;
			readonly onRequestCancelFn: (listenerFn: (id: string) => void) => () => void;
		};
		readonly save: {
			readonly readFn: (key: SaveKey, slot?: SaveSlot) => Promise<Uint8Array | null>;
			readonly writeFn: (
				key: SaveKey,
				bytes: Uint8Array,
				slot?: "current" | "manual",
			) => Promise<void>;
			readonly clearFn: (key: SaveKey) => Promise<void>;
			readonly listFn: (key: SaveKey) => Promise<readonly SaveSlotInfo[]>;
			readonly restoreFn: (key: SaveKey, bytes: Uint8Array) => Promise<void>;
		};
		readonly diagnostics: {
			readonly writeFn: (record: DiagnosticRecordSchema.Type) => Promise<void>;
			readonly writeApplicationFn: (record: ApplicationLogRecordSchema.Type) => Promise<void>;
			readonly openDirectoryFn: () => Promise<void>;
			readonly exportFn: () => Promise<boolean>;
		};
		readonly incident: {
			readonly writeFn: (incident: GameIncidentWriteSchema.Type) => Promise<void>;
		};
		readonly userData: {
			readonly hardResetFn: () => Promise<void>;
			readonly openDirectoryFn: () => Promise<void>;
		};
		readonly window: {
			readonly readModeFn: () => Promise<WindowModeSchema.Type>;
			readonly writeModeFn: (mode: WindowModeSchema.Type) => Promise<void>;
			readonly onModeChangedFn: (
				listenerFn: (mode: WindowModeSchema.Type) => void,
			) => () => void;
		};
		readonly lifecycle: {
			/** Unlocked awake milliseconds for simulation only; never a persisted timestamp. */
			readonly readTickTimeFn: () => Promise<number>;
			readonly onSystemPauseFn: (listenerFn: () => void) => () => void;
			readonly waitUntilVisibleFn: () => Promise<number>;
			readonly onBeforeCloseFn: (listenerFn: () => Promise<void>) => () => void;
			readonly onBeforeCloseReadyFn: (listenerFn: () => Promise<void>) => () => void;
			readonly onCloseFailedFn: (listenerFn: (error: unknown) => void) => () => void;
			readonly requestCloseFn: () => Promise<void>;
			readonly forceCloseFn: () => void;
		};
	}
}
