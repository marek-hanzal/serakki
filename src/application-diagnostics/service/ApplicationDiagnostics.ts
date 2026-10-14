import { Context, type Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecord";
import type { DiagnosticRecord } from "~/application-diagnostics/schema/DiagnosticRecord";

/** Process-selected diagnostics transport; log writes return before native persistence settles. */
export interface ApplicationDiagnostics {
	readonly writeApplicationLogFx: (
		record: ApplicationLogRecordSchema.Type,
	) => Effect.Effect<void>;
	readonly writeDiagnosticRecordFx: (record: DiagnosticRecord) => Effect.Effect<void>;
}

export const ApplicationDiagnostics =
	Context.Service<ApplicationDiagnostics>("ApplicationDiagnostics");
