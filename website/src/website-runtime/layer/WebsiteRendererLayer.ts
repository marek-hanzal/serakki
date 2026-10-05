import { Effect, Layer } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import type { ApplicationLogRecordSchema } from "~electron/contract/diagnostics/ApplicationLogRecord";
import type { DiagnosticRecord } from "~electron/contract/diagnostics/DiagnosticRecord";

const writeBrowserDiagnosticFx = (record: ApplicationLogRecordSchema.Type | DiagnosticRecord) =>
	Effect.sync(() => {
		if (record.level === "warning") console.warn(record);
		else if (record.level === "error" || record.level === "fatal") console.error(record);
	});

/** Every public/demo document installs this browser diagnostics capability in its own renderer. */
export const WebsiteRendererLayer = Layer.succeed(ApplicationDiagnostics, {
	writeApplicationLogFx: writeBrowserDiagnosticFx,
	writeDiagnosticRecordFx: writeBrowserDiagnosticFx,
	openDirectoryFx: Effect.die("The website has no diagnostic directory."),
	exportFx: Effect.die("The website has no native diagnostic export."),
});
