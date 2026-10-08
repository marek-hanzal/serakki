import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { readRendererLifecycleFx } from "~/application-runtime/fx/readRendererLifecycleFx";

type MainMenuExitCommandState =
	| {
			readonly kind: "idle";
	  }
	| {
			readonly kind: "pending";
	  }
	| {
			readonly kind: "error";
			readonly error: unknown;
	  }
	| {
			readonly kind: "requested";
	  }
	| {
			readonly kind: "fatal";
			readonly cause: Cause.Cause<unknown>;
	  };

const MainMenuExitCommandStateAtom = Atom.make<MainMenuExitCommandState>({
	kind: "idle",
}).pipe(Atom.keepAlive);

const MainMenuExitCommandRunnerAtom = RendererCommandRuntime.fn((_input: void) =>
	Effect.gen(function* () {
		const exit = yield* Effect.exit(
			readRendererLifecycleFx().pipe(Effect.flatMap((lifecycle) => lifecycle.requestCloseFx)),
		);
		if (Exit.isFailure(exit)) {
			if (Cause.hasInterruptsOnly(exit.cause)) {
				return yield* Effect.failCause(exit.cause);
			}
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isNone(failure)) {
				yield* Atom.set(MainMenuExitCommandStateAtom, {
					kind: "fatal",
					cause: exit.cause,
				});
				return yield* Effect.failCause(exit.cause);
			}
			yield* Atom.set(MainMenuExitCommandStateAtom, {
				kind: "error",
				error: failure.value,
			});
			return;
		}
		yield* Atom.set(MainMenuExitCommandStateAtom, {
			kind: "requested",
		});
	}),
).pipe(Atom.keepAlive);

/**
 * Owns one synchronous native-exit request across Main Menu React remounts.
 * Native exit pending/error state remains registry-owned across remounts.
 */
export const MainMenuExitCommandAtom = Atom.writable(
	(get) => {
		const state = get(MainMenuExitCommandStateAtom);
		if (state.kind === "fatal") throw state.cause;
		return state;
	},
	(context) => {
		const state = context.get(MainMenuExitCommandStateAtom);
		if (state.kind === "pending" || state.kind === "fatal") return;
		context.set(MainMenuExitCommandStateAtom, {
			kind: "pending",
		});
		context.set(MainMenuExitCommandRunnerAtom, undefined);
	},
).pipe(Atom.keepAlive);
