import { Effect } from "effect";

import { ActionLoadingMinimumDurationMs } from "~/launcher/constant/ActionLoadingMinimumDurationMs";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";

const waitForVisibleActionHoldFx = () =>
	Effect.callback<void>((resumeFn) => {
		if (document.visibilityState === "hidden") {
			resumeFn(Effect.void);
			return;
		}
		const cleanupFn = () => {
			document.removeEventListener("visibilitychange", onVisibilityChangeFn);
			window.clearTimeout(holdId);
		};
		const completeFn = () => {
			cleanupFn();
			resumeFn(Effect.void);
		};
		const onVisibilityChangeFn = () => {
			if (document.visibilityState === "hidden") completeFn();
		};
		document.addEventListener("visibilitychange", onVisibilityChangeFn);
		const holdId = window.setTimeout(completeFn, ActionLoadingMinimumDurationMs);
		return Effect.sync(cleanupFn);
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
