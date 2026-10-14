import { Effect, Layer } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecord";
import type { DiagnosticRecord } from "~/application-diagnostics/schema/DiagnosticRecord";

const writeBrowserDiagnosticFx = (record: ApplicationLogRecordSchema.Type | DiagnosticRecord) =>
	Effect.sync(() => {
		if (record.level === "warning") console.warn(record);
		else if (record.level === "error" || record.level === "fatal") console.error(record);
	});

/** Every public/demo document installs this browser diagnostics capability in its own renderer. */
export const WebsiteRendererLayer = Layer.succeed(ApplicationDiagnostics, {
	writeApplicationLogFx: writeBrowserDiagnosticFx,
	writeDiagnosticRecordFx: writeBrowserDiagnosticFx,
});
