import { Context, type Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";

/** Best-effort diagnostics queue; explicit lifecycle flushes still return before persistence. */
export interface ApplicationDiagnostics {
	readonly writeApplicationLogFx: (
		record: ApplicationLogRecordSchema.Type,
	) => Effect.Effect<void>;
	readonly writeDiagnosticRecordFx: (
		record: DiagnosticRecordSchema.Type,
		delivery?: {
			readonly flush: true;
		},
	) => Effect.Effect<void>;
}

export const ApplicationDiagnostics =
	Context.Service<ApplicationDiagnostics>("ApplicationDiagnostics");
