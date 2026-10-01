import { Effect } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

export const openDiagnosticDirectoryFx = Effect.fn("openDiagnosticDirectoryFx")(function* () {
	const diagnostics = yield* ApplicationDiagnostics;
	yield* diagnostics.openDirectoryFx;
});
