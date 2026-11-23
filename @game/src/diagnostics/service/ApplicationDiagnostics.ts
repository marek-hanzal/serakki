import { Context, type Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~/diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticRecordSchema } from "~/diagnostics/schema/DiagnosticRecordSchema";

/** Best-effort diagnostics queue; a fatal application log flushes but still returns before persistence. */
export interface ApplicationDiagnostics {
	readonly writeApplicationLogFx: (
		record: ApplicationLogRecordSchema.Type,
	) => Effect.Effect<void>;
	readonly writeDiagnosticRecordFx: (record: DiagnosticRecordSchema.Type) => Effect.Effect<void>;
}

export const ApplicationDiagnostics =
	Context.Service<ApplicationDiagnostics>("ApplicationDiagnostics");
