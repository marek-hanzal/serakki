import { Effect } from "effect";

import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";
import type { DiagnosticLog } from "~/diagnostics/service/DiagnosticLog";

export namespace writeFatalApplicationLogFx {
	export interface Props {
		/** Reopens the application's own log over its diagnostics directory. */
		readonly openLogFx: Effect.Effect<
			Pick<DiagnosticLog, "writeApplicationFx" | "closeFx">,
			unknown
		>;
		readonly error: unknown;
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
	}
}

/** Reopens the common root when the main Effect fails outside its owned log lifetime. */
export const writeFatalApplicationLogFx = Effect.fn("writeFatalApplicationLogFx")(
	({ openLogFx, error, pathRoots }: writeFatalApplicationLogFx.Props) =>
		Effect.gen(function* () {
			const diagnostics = yield* openLogFx;
			yield* diagnostics
				.writeApplicationFx({
					level: "fatal",
					message: "Application lifecycle failed",
					body: formatApplicationDiagnosticTextFn({
						value: error,
						pathRoots,
					}),
				})
				.pipe(Effect.ensuring(diagnostics.closeFx.pipe(Effect.catch(() => Effect.void))));
		}),
);
