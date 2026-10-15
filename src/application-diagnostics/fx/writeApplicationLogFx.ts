import { Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

/** Enqueues a best-effort application log without joining persistence. */
export const writeApplicationLogFx = Effect.fnUntraced(function* (
	record: ApplicationLogRecordSchema.Type,
) {
	const diagnostics = yield* ApplicationDiagnostics;
	yield* diagnostics.writeApplicationLogFx(record);
});
