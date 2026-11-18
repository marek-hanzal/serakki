import { Cause, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { requestRendererCloseFx } from "~/application-runtime/fx/requestRendererCloseFx";

export namespace MainMenuExitCommandAtom {
	export type State =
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
		  };
}

const MainMenuExitCommandRunnerAtom = RendererCommandRuntime.fn(
	(_input: void) => requestRendererCloseFx,
).pipe(Atom.keepAlive);

/**
 * Owns one synchronous native-exit request across Main Menu React remounts.
 * Native exit pending/error state remains registry-owned across remounts.
 */
export const MainMenuExitCommandAtom = Atom.writable(
	(get): MainMenuExitCommandAtom.State => {
		const result = get(MainMenuExitCommandRunnerAtom);
		if (
			result.waiting ||
			(AsyncResult.isFailure(result) && Cause.hasInterruptsOnly(result.cause))
		)
			return {
				kind: "pending",
			};
		if (AsyncResult.isSuccess(result))
			return {
				kind: "requested",
			};
		if (!AsyncResult.isFailure(result))
			return {
				kind: "idle",
			};
		const failure = readExactCauseFailureFn(result.cause);
		if (Option.isNone(failure)) throw result.cause;
		return {
			kind: "error",
			error: failure.value,
		};
	},
	(context) => {
		const result = context.get(MainMenuExitCommandRunnerAtom);
		if (
			result.waiting ||
			(AsyncResult.isFailure(result) && Option.isNone(readExactCauseFailureFn(result.cause)))
		)
			return;
		context.set(MainMenuExitCommandRunnerAtom, undefined);
	},
).pipe(Atom.keepAlive);
