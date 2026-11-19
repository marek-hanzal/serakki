import type { Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticLastGameSchema } from "~/application-diagnostics/schema/DiagnosticLastGameSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";

/** Process-owned bounded diagnostic log capability used by native and HTTP diagnostics. */
export interface DiagnosticLog {
	readonly readLastGameFx: Effect.Effect<DiagnosticLastGameSchema.Type | null, unknown, never>;
	readonly snapshotFx: Effect.Effect<readonly DiagnosticLog.File[], unknown, never>;
	readonly writeFx: (record: DiagnosticRecordSchema.Type) => Effect.Effect<void, unknown, never>;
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
}
