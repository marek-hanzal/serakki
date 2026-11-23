import { Effect } from "effect";
import type { DiagnosticsFiles } from "~/diagnostics/service/DiagnosticsFiles";

/** `readPackageIdFx` names the last game opened this run; null exports diagnostics without saves. */
export const createElectronDiagnosticsFilesFx = Effect.fn("createElectronDiagnosticsFilesFx")(
	(
		readApiFn: () => Window["serakki"]["diagnostics"],
		readPackageIdFx: Effect.Effect<string | null>,
	) =>
		Effect.succeed({
			openDirectoryFx: Effect.tryPromise({
				try: () => readApiFn().openDirectoryFn(),
				catch: (cause) => cause,
			}),
			exportFx: readPackageIdFx.pipe(
				Effect.flatMap((packageId) =>
					Effect.tryPromise({
						try: () => readApiFn().exportFn(packageId),
						catch: (cause) => cause,
					}),
				),
			),
		} satisfies DiagnosticsFiles),
);
