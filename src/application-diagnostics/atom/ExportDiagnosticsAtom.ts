import { Cause, Effect, Exit } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

type ExportDiagnosticsState =
	| {
			readonly kind: "idle" | "pending";
	  }
	| {
			readonly kind: "error";
			readonly error: unknown;
	  };

const stateAtom = Atom.make<ExportDiagnosticsState>({
	kind: "idle",
}).pipe(Atom.keepAlive);

const runnerAtom = RendererCommandRuntime.fn((_: void) =>
	Effect.gen(function* () {
		const diagnostics = yield* ApplicationDiagnostics;
		const result = yield* Effect.exit(diagnostics.exportFx);
		if (Exit.isFailure(result)) {
			if (Cause.hasInterruptsOnly(result.cause)) return yield* Effect.failCause(result.cause);
			yield* Atom.set(stateAtom, {
				kind: "error",
				error: Cause.squash(result.cause),
			});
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
		if (context.get(stateAtom).kind === "pending") return;
		context.set(stateAtom, {
			kind: "pending",
		});
		context.set(runnerAtom, undefined);
	},
).pipe(Atom.keepAlive);
