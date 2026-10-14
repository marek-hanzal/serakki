import { Effect } from "effect";
import type { DiagnosticRecord } from "~/application-diagnostics/schema/DiagnosticRecord";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

/** Enqueues a best-effort diagnostic record without joining persistence. */
export const writeDiagnosticRecordFx = Effect.fnUntraced(function* (record: DiagnosticRecord) {
	const diagnostics = yield* ApplicationDiagnostics;
	yield* diagnostics.writeDiagnosticRecordFx(record);
});
