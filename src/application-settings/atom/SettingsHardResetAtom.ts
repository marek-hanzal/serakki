import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { Cause, Effect, Exit } from "effect";
import * as Atom from "effect/reactivity/Atom";

type HardResetState =
	| {
			readonly kind: "idle" | "pending";
	  }
	| {
			readonly kind: "error";
			readonly error: unknown;
	  };

const stateAtom = Atom.make<HardResetState>({
	kind: "idle",
}).pipe(Atom.keepAlive);

const runnerAtom = RendererCommandRuntime.fn((_: void) =>
	Effect.gen(function* () {
		const userData = yield* ApplicationUserData;
		const result = yield* Effect.exit(userData.hardResetFx);
		if (Exit.isFailure(result)) {
			if (Cause.hasInterruptsOnly(result.cause)) return yield* Effect.failCause(result.cause);
			yield* Atom.set(stateAtom, {
				kind: "error",
				error: Cause.squash(result.cause),
			});
		}
		// Successful admission remains pending until Electron replaces this process.
	}),
).pipe(Atom.keepAlive);

/** Admits one confirmed destructive reset, including across Dev page remounts. */
export const SettingsHardResetAtom = Atom.writable(
	(get) => get(stateAtom),
	(context) => {
		if (context.get(stateAtom).kind === "pending") return;
		context.set(stateAtom, {
			kind: "pending",
		});
		context.set(runnerAtom, undefined);
	},
).pipe(Atom.keepAlive);
