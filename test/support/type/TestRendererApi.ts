import type { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";
import type { StudioMcpRequestSchema } from "~/authoring-mcp/schema/StudioMcpRequestSchema";
import type { StudioMcpResultSchema } from "~/authoring-mcp/schema/StudioMcpResultSchema";
import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import type { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import type { InstallationStatus } from "~electron/contract/cli/InstallationStatus";
import type { CompletionStatus } from "~electron/contract/cli/CompletionStatus";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { readPreferredLanguagesFn } from "~electron/contract/localization/readPreferredLanguagesFn";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import type { StudioProjectTransport } from "~/project-authoring/type/StudioProjectTransport";
import type { StudioSourceExportSchema } from "~/project-authoring/schema/StudioSourceExportSchema";
import type { StudioMcpCommandResultSchema } from "~/authoring-mcp/schema/StudioMcpCommandResultSchema";
import type { StudioMcpCommandSchema } from "~/authoring-mcp/schema/StudioMcpCommandSchema";
import type { StudioMcpOverviewSchema } from "~/authoring-mcp/schema/StudioMcpOverviewSchema";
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

	export interface GameDirectoryStudioBuildInstall {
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
			readonly installStudioBuildFn: (
				record: GameDirectoryStudioBuildInstall,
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
			readonly readLastPackageIdFn: () => Promise<IdSchema.Type | null>;
			readonly writeLastPackageIdFn: (packageId: IdSchema.Type) => Promise<void>;
		};
		readonly localization: {
			readonly readPreferredLanguagesFn: readPreferredLanguagesFn;
		};
		readonly studio: {
			readonly statusFn: () => Promise<TestStudioProjectTransport.ServiceStatus>;
			readonly awaitIdleFn: () => Promise<StudioProjectTransport.Result<void>>;
			readonly saveBuildVersionFn: (
				request: TestStudioProjectTransport.SaveBuildVersionRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.BuildVersion>>;
			readonly buildProjectFn: (
				request: TestStudioProjectTransport.BuildRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Build>>;
			readonly saveProjectBuildFn: (
				request: StudioProjectTransport.ReadBuildRequest,
			) => Promise<StudioProjectTransport.Result<boolean>>;
			readonly createProjectFn: (
				projectId: string,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Project>>;
			readonly deleteProjectFn: (
				projectId: string,
			) => Promise<StudioProjectTransport.Result<void>>;
			readonly deleteItemFn: (
				request: TestStudioProjectTransport.DeleteItemRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Commit>>;
			readonly saveResourceMetadataFn: (
				request: TestStudioProjectTransport.SaveResourceMetadataRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Project>>;
			readonly deleteResourceFn: (
				request: TestStudioProjectTransport.DeleteResourceRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Project>>;
			readonly importJsonDirectoryFn: () => Promise<
				StudioProjectTransport.Result<ProjectDescriptorSchema.Type | null>
			>;
			readonly importResourcesFn: (
				request: StudioProjectTransport.ImportResourcesRequest,
			) => Promise<
				StudioProjectTransport.Result<TestStudioProjectTransport.ImportResourcesResult>
			>;
			readonly exportJsonDirectoryFn: (
				projectId: string,
			) => Promise<StudioProjectTransport.Result<StudioSourceExportSchema.Type | null>>;
			readonly listProjectsFn: () => Promise<
				StudioProjectTransport.Result<
					ReadonlyArray<TestStudioProjectTransport.ProjectCandidate>
				>
			>;
			readonly dismissInvalidProjectFn: (
				root: string,
			) => Promise<StudioProjectTransport.Result<void>>;
			readonly openProjectDirectoryFn: (
				root: string,
			) => Promise<StudioProjectTransport.Result<void>>;
			readonly readProjectFn: (
				projectId: string,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Project | null>>;
			readonly refreshProjectFn: (
				request: TestStudioProjectTransport.RefreshProjectRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Project>>;
			readonly onProjectChangedFn: (listenerFn: (projectId: string) => void) => () => void;
			readonly replaceConfigFn: (
				request: TestStudioProjectTransport.ReplaceConfigRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Commit>>;
			readonly replaceResourceFn: (
				request: TestStudioProjectTransport.ReplaceResourceRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Project>>;
			readonly upsertItemFn: (
				request: TestStudioProjectTransport.UpsertItemRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Commit>>;
			readonly listNotesFn: (
				projectId: string,
			) => Promise<
				StudioProjectTransport.Result<ReadonlyArray<TestStudioProjectTransport.Note>>
			>;
			readonly createNoteFn: (
				request: TestStudioProjectTransport.CreateNoteRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Note>>;
			readonly updateNoteFn: (
				request: TestStudioProjectTransport.UpdateNoteRequest,
			) => Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Note>>;
			readonly deleteNoteFn: (
				request: TestStudioProjectTransport.DeleteNoteRequest,
			) => Promise<StudioProjectTransport.Result<void>>;
		};
		readonly studioMcp: {
			readonly readOverviewFn: () => Promise<StudioMcpOverviewSchema.Type>;
			readonly commandFn: (
				command: StudioMcpCommandSchema.Type,
			) => Promise<StudioMcpCommandResultSchema.Type>;
			readonly onOverviewChangedFn: (
				listenerFn: (overview: StudioMcpOverviewSchema.Type) => void,
			) => () => void;
			readonly setProjectContextFn: (projectId: string) => Promise<void>;
			readonly clearProjectContextFn: (projectId: string) => Promise<void>;
			readonly onRequestFn: (
				listenerFn: (request: StudioMcpRequestSchema.Type) => void,
			) => () => void;
			readonly respondRequestFn: (response: {
				readonly id: string;
				readonly result?: StudioMcpResultSchema.Type;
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
