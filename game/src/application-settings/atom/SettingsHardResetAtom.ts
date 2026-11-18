import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

type HardResetState =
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
		const userData = yield* ApplicationUserData;
		return yield* userData.hardResetFx;
	}),
).pipe(Atom.keepAlive);

/** Admits one confirmed destructive reset, including across Dev page remounts. */
export const SettingsHardResetAtom = Atom.writable(
	(get) =>
		AsyncResult.match(get(runnerAtom), {
			onInitial: ({ waiting }): HardResetState => ({
				kind: waiting ? "pending" : "idle",
			}),
			// Successful admission remains pending until Electron replaces this process.
			onSuccess: (): HardResetState => ({
				kind: "pending",
			}),
			onFailure: (result): HardResetState => {
				if (result.waiting || Cause.hasInterruptsOnly(result.cause))
					return {
						kind: "pending",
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
		}),
	(context) => {
		const result = context.get(runnerAtom);
		if (result.waiting || AsyncResult.isSuccess(result)) return;
		if (AsyncResult.isFailure(result) && Option.isNone(readExactCauseFailureFn(result.cause)))
			return;
		context.set(runnerAtom, undefined);
	},
).pipe(Atom.keepAlive);
