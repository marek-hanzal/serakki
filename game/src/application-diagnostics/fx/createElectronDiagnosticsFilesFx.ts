import { Effect } from "effect";
import type { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";

export const createElectronDiagnosticsFilesFx = Effect.fn("createElectronDiagnosticsFilesFx")(
	(readApiFn: () => Window["serakki"]["diagnostics"]) =>
		Effect.succeed({
			openDirectoryFx: Effect.tryPromise({
				try: () => readApiFn().openDirectoryFn(),
				catch: (cause) => cause,
			}),
			exportFx: Effect.tryPromise({
				try: () => readApiFn().exportFn(),
				catch: (cause) => cause,
			}),
		} satisfies DiagnosticsFiles),
);
