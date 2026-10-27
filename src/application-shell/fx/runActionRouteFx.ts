import { Effect } from "effect";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";

/** Keeps heavy host work outside an active route transition; it adds no artificial loading hold. */
export const runActionRouteFx = Effect.fn("runActionRouteFx")(
	<Result, Error, Requirements>(action: Effect.Effect<Result, Error, Requirements>) =>
		waitForActiveViewTransitionFx().pipe(Effect.andThen(action)),
);
