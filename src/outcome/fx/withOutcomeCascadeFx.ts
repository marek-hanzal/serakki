import { Effect } from "effect";
import { OutcomeCascadeFx } from "~/outcome/context/OutcomeCascadeFx";

/** Each outermost interaction lends one bounded allowance to all nested siblings.
 * Rejection and interruption discard it together with the unpublished draft. */
export const withOutcomeCascadeFx = Effect.fn("withOutcomeCascadeFx")(function* <A, E, R>(
	program: Effect.Effect<A, E, R>,
) {
	if ((yield* OutcomeCascadeFx) !== undefined) return yield* program;
	let remaining = 128;
	return yield* program.pipe(
		Effect.provideService(
			OutcomeCascadeFx,
			Effect.sync(() => {
				if (remaining === 0) return false;
				remaining -= 1;
				return true;
			}),
		),
	);
});
