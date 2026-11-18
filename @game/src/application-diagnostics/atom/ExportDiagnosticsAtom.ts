import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

type ExportDiagnosticsState =
	| {
			readonly kind: "idle" | "pending";
	  }
	| {
			readonly kind: "error";
			readonly error: unknown;
	  }
	| {
			readonly kind: "fatal";
			readonly cause: Cause.Cause<unknown>;
	  };

const runnerAtom = RendererCommandRuntime.fn((_: void) =>
	Effect.gen(function* () {
		const diagnostics = yield* DiagnosticsFiles;
		return yield* diagnostics.exportFx ??
			Effect.fail(new Error("Exporting diagnostics is unavailable in this host."));
	}),
).pipe(Atom.keepAlive);

/** Owns the one-at-a-time native diagnostics export initiated from Main Menu. */
export const ExportDiagnosticsAtom = Atom.writable(
	(get): ExportDiagnosticsState => {
		const result = get(runnerAtom);
		if (
			result.waiting ||
			(AsyncResult.isFailure(result) && Cause.hasInterruptsOnly(result.cause))
		)
			return {
				kind: "pending",
			};
		if (!AsyncResult.isFailure(result))
			return {
				kind: "idle",
			};
		const failure = readExactCauseFailureFn(result.cause);
		return Option.isSome(failure)
			? {
					kind: "error",
					error: failure.value,
				}
			: {
					kind: "fatal",
					cause: result.cause,
				};
	},
	(context) => {
		const result = context.get(runnerAtom);
		// The runner claims pending synchronously; interrupted and fatal commands stay closed.
		if (
			result.waiting ||
			(AsyncResult.isFailure(result) && Option.isNone(readExactCauseFailureFn(result.cause)))
		)
			return;
		context.set(runnerAtom, undefined);
	},
).pipe(Atom.keepAlive);
