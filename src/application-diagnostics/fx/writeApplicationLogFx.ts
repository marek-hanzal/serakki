import { Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecord";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

/** Resolves the selected diagnostics authority without joining native persistence. */
export const writeApplicationLogFx = Effect.fnUntraced(function* (
	record: ApplicationLogRecordSchema.Type,
) {
	const diagnostics = yield* ApplicationDiagnostics;
	yield* diagnostics.writeApplicationLogFx(record);
});
