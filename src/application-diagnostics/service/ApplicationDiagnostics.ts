import { Context, type Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~electron/contract/diagnostics/ApplicationLogRecord";
import type { DiagnosticRecord } from "~electron/contract/diagnostics/DiagnosticRecord";

/** Process-selected diagnostics transport; log writes return before native persistence settles. */
export interface ApplicationDiagnostics {
	readonly writeApplicationLogFx: (
		record: ApplicationLogRecordSchema.Type,
	) => Effect.Effect<void>;
	readonly writeDiagnosticRecordFx: (record: DiagnosticRecord) => Effect.Effect<void>;
	readonly openDirectoryFx: Effect.Effect<void, unknown>;
	readonly exportFx: Effect.Effect<boolean, unknown>;
}

export const ApplicationDiagnostics =
	Context.Service<ApplicationDiagnostics>("ApplicationDiagnostics");
