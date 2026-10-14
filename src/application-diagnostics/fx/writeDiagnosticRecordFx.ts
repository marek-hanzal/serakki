import { Effect } from "effect";
import type { DiagnosticRecord } from "~/application-diagnostics/schema/DiagnosticRecord";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

/** Resolves the selected diagnostics authority without joining native persistence. */
export const writeDiagnosticRecordFx = Effect.fnUntraced(function* (record: DiagnosticRecord) {
	const diagnostics = yield* ApplicationDiagnostics;
	yield* diagnostics.writeDiagnosticRecordFx(record);
});
