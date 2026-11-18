import { Effect } from "effect";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

/** Enqueues a best-effort diagnostic record without joining persistence. */
export const writeDiagnosticRecordFx = Effect.fnUntraced(function* (
	record: DiagnosticRecordSchema.Type,
) {
	const diagnostics = yield* ApplicationDiagnostics;
	yield* diagnostics.writeDiagnosticRecordFx(record);
});
