import { Effect } from "effect";

import { ActionLoadingMinimumDurationMs } from "~/launcher/constant/ActionLoadingMinimumDurationMs";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";

const waitForVisibleActionHoldFx = () =>
	Effect.gen(function* () {
		if (document.visibilityState === "hidden") return;
		yield* Effect.raceFirst(
			Effect.sleep(ActionLoadingMinimumDurationMs),
			Effect.callback<void>((resumeFn) => {
				const cleanupFn = () =>
					document.removeEventListener("visibilitychange", onVisibilityChangeFn);
				const onVisibilityChangeFn = () => {
					// Sample at dispatch: even a same-turn hidden interval releases this hold.
					if (document.visibilityState !== "hidden") return;
					cleanupFn();
					resumeFn(Effect.void);
				};
				document.addEventListener("visibilitychange", onVisibilityChangeFn);
				return Effect.sync(cleanupFn);
			}),
		);
	});

/** Lets an action route enter cleanly, then remain pending long enough to read deliberately. */
export const runActionRouteFx = Effect.fn("runActionRouteFx")(
	<Result, Error, Requirements>(action: Effect.Effect<Result, Error, Requirements>) =>
		Effect.all(
			[
				waitForActiveViewTransitionFx().pipe(Effect.andThen(action)),
				waitForVisibleActionHoldFx(),
			],
			{
				concurrency: "unbounded",
			},
		).pipe(Effect.map(([result]) => result)),
);
