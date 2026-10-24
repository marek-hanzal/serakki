import { NoPlatformOverlayLayer } from "~/platform-overlay/layer/NoPlatformOverlayLayer";
import { Effect, Layer } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { NoPlatformIdentityLayer } from "~/platform-identity/layer/NoPlatformIdentityLayer";

const writeBrowserDiagnosticFx = (
	record: ApplicationLogRecordSchema.Type | DiagnosticRecordSchema.Type,
) =>
	Effect.sync(() => {
		if (record.level === "warning") console.warn(record);
		else if (record.level === "error" || record.level === "fatal") console.error(record);
	});

/** Every public/demo document installs this browser diagnostics capability in its own renderer. */
export const WebsiteRendererLayer = Layer.mergeAll(
	NoPlatformIdentityLayer,
	NoPlatformOverlayLayer,
	Layer.succeed(ApplicationDiagnostics, {
		writeApplicationLogFx: writeBrowserDiagnosticFx,
		writeDiagnosticRecordFx: writeBrowserDiagnosticFx,
	}),
);
