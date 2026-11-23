import { Cause, Effect, Option } from "effect";

import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";

/** Audio is best effort for every host mixer: a non-interrupt failure is logged and play continues. */
export const reportGameAudioFailureFx = <A, E, R>(effect: Effect.Effect<A, E, R>, message: string) =>
	effect.pipe(
		Effect.catchCause((cause) =>
			Cause.hasInterruptsOnly(cause)
				? Effect.void
				: Effect.sync(() => {
						const failure = readExactCauseFailureFn(cause);
						console.error(message, Option.isSome(failure) ? failure.value : cause);
					}),
		),
	);
