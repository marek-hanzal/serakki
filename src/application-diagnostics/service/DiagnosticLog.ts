import type { Effect } from "effect";
import type { DiagnosticRecord } from "~/application-diagnostics/schema/DiagnosticRecord";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecord";

/** Process-owned bounded diagnostic log capability used by native and HTTP diagnostics. */
export interface DiagnosticLog {
	readonly directoryPath: string;
	readonly readLastGameFx: Effect.Effect<DiagnosticLog.LastGame | null, unknown, never>;
	readonly snapshotFx: Effect.Effect<readonly DiagnosticLog.File[], unknown, never>;
	readonly writeFx: (record: DiagnosticRecord) => Effect.Effect<void, unknown, never>;
	/** Local Editor debugging only; excluded from support bundles and renderer IPC. */
	readonly writeEditorMcpFx: (
		record: ApplicationLogRecordSchema.Type,
	) => Effect.Effect<void, unknown, never>;
	readonly writeApplicationFx: (
		record: ApplicationLogRecordSchema.Type,
	) => Effect.Effect<void, unknown, never>;
	readonly openDirectoryFx: Effect.Effect<void, unknown, never>;
	readonly closeFx: Effect.Effect<void, unknown, never>;
}

export namespace DiagnosticLog {
	export interface File {
		readonly name: string;
		readonly bytes: Uint8Array;
	}

	export interface LastGame {
		readonly packageId: string;
		readonly contentHash: string;
		readonly version: string;
		readonly serakki: string;
	}
}
