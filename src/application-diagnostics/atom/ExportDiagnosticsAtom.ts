import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";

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

const stateAtom = Atom.make<ExportDiagnosticsState>({
	kind: "idle",
}).pipe(Atom.keepAlive);

const runnerAtom = RendererCommandRuntime.fn((_: void) =>
	Effect.gen(function* () {
		const diagnostics = yield* DiagnosticsFiles;
		const result = yield* Effect.exit(
			diagnostics.exportFx ??
				Effect.fail(new Error("Exporting diagnostics is unavailable in this host.")),
		);
		if (Exit.isFailure(result)) {
			if (Cause.hasInterruptsOnly(result.cause)) return yield* Effect.failCause(result.cause);
			const failure = readExactCauseFailureFn(result.cause);
			yield* Atom.set(
				stateAtom,
				Option.isSome(failure)
					? {
							kind: "error",
							error: failure.value,
						}
					: {
							kind: "fatal",
							cause: result.cause,
						},
			);
			if (Option.isNone(failure)) return yield* Effect.failCause(result.cause);
			return;
		}
		yield* Atom.set(stateAtom, {
			kind: "idle",
		});
	}),
).pipe(Atom.keepAlive);

/** Owns the one-at-a-time native diagnostics export initiated from Main Menu. */
export const ExportDiagnosticsAtom = Atom.writable(
	(get) => get(stateAtom),
	(context) => {
		const state = context.get(stateAtom);
		if (state.kind === "pending" || state.kind === "fatal") return;
		context.set(stateAtom, {
			kind: "pending",
		});
		context.set(runnerAtom, undefined);
	},
).pipe(Atom.keepAlive);
