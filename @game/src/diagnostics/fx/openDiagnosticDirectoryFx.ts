import { Effect } from "effect";
import { DiagnosticsFiles } from "~/diagnostics/service/DiagnosticsFiles";

export const openDiagnosticDirectoryFx = Effect.fn("openDiagnosticDirectoryFx")(function* () {
	yield* (yield* DiagnosticsFiles).openDirectoryFx;
});
