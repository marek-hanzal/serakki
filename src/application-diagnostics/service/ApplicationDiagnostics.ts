import { Context, type Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecord";
import type { DiagnosticRecord } from "~/application-diagnostics/schema/DiagnosticRecord";

/** Best-effort diagnostics queue; explicit lifecycle flushes still return before persistence. */
export interface ApplicationDiagnostics {
	readonly writeApplicationLogFx: (
		record: ApplicationLogRecordSchema.Type,
	) => Effect.Effect<void>;
	readonly writeDiagnosticRecordFx: (
		record: DiagnosticRecord,
		delivery?: {
			readonly flush: true;
		},
	) => Effect.Effect<void>;
}

export const ApplicationDiagnostics =
	Context.Service<ApplicationDiagnostics>("ApplicationDiagnostics");
