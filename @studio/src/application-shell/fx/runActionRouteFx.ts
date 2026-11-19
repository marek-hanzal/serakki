import { Effect } from "effect";
import { waitForActiveViewTransitionFx } from "~studio/application-shell/fx/waitForActiveViewTransitionFx";

/**
 * Animation and action preparation follow the exact route's cancellation,
 * including native exit. The installed service retains accepted finalization.
 */
export const runActionRouteFx = Effect.fn("runActionRouteFx")(
	<Result, Error, Requirements>(action: Effect.Effect<Result, Error, Requirements>) =>
		waitForActiveViewTransitionFx().pipe(Effect.andThen(action)),
);
