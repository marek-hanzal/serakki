import type { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import type { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import type { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import type { SoundSettings } from "~/application-settings/type/SoundSettings";
import type { SoundVolumeSchema } from "~/application-settings/schema/SoundVolumeSchema";

/** Synthetic callbacks for isolated product scenarios; production transport has owning HTTP suites. */
export namespace TestRendererApi {
	export interface GameDirectoryFile {
		readonly packageId: string;
		readonly contentHash: string;
		readonly title: string;
		readonly iconUrl?: string;
		readonly version: string;
		readonly serakki: string;
		readonly source: "bundled" | "user";
		/** Host designation of the fixed bundled default directory slot, inherited by its user override. */
		readonly isDefault?: boolean;
		readonly overridesBundled: boolean;
	}

	export interface GameDirectoryLoadedFile extends GameDirectoryFile {
		readonly resourceSessionId?: string;
		readonly config: unknown;
		readonly resources: ReadonlyArray<{
			readonly uid: IdSchema.Type;
			readonly type: "artwork" | "image" | "music" | "sfx";
			readonly url: string;
		}>;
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
		readonly directory: {
			readonly listFn: () => Promise<ReadonlyArray<GameDirectoryFile>>;
			readonly readFn: (packageId: string) => Promise<ReadonlyArray<GameDirectoryLoadedFile>>;
			readonly releaseResourcesFn: (sessionIds: ReadonlyArray<string>) => Promise<void>;
			readonly selectImportFileFn: () => Promise<string | null>;
			readonly importFn: (sourcePath: string) => Promise<GameDirectoryFile>;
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
		readonly launcher: {
			readonly readLastPackageIdFn: () => Promise<OpaqueIdSchema.Type | null>;
			readonly writeLastPackageIdFn: (packageId: OpaqueIdSchema.Type) => Promise<void>;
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
			readonly readSimulationPauseFn: () => Promise<{
				revision: number;
				paused: boolean;
			}>;
			readonly onSimulationPauseFn: (
				listenerFn: (state: { revision: number; paused: boolean }) => void,
			) => () => void;
			readonly onSystemPauseFn: (listenerFn: () => void) => () => void;
			readonly waitUntilVisibleFn: () => Promise<number>;
			readonly onBeforeCloseFn: (listenerFn: () => Promise<void>) => () => void;
			readonly onBeforeCloseReadyFn: (listenerFn: () => Promise<void>) => () => void;
			readonly requestCloseFn: () => Promise<void>;
			readonly forceCloseFn: () => void;
		};
	}
}
