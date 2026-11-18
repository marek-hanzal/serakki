import { Effect } from "effect";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";

export const openDiagnosticDirectoryFx = Effect.fn("openDiagnosticDirectoryFx")(function* () {
	const diagnostics = yield* DiagnosticsFiles;
	if (diagnostics.openDirectoryFx === undefined)
		return yield* Effect.fail(new Error("Opening diagnostics is unavailable in this host."));
	yield* diagnostics.openDirectoryFx;
});
