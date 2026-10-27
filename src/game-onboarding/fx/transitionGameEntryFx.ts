import { Effect } from "effect";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";

/** Animates one synchronous presentation commit; package acquisition stays outside the native update. */
export const transitionGameEntryFx = Effect.fn("transitionGameEntryFx")(function* (
	updateFn: () => void,
) {
	yield* waitForActiveViewTransitionFx();
	if (document.hidden || typeof document.startViewTransition !== "function") {
		yield* Effect.sync(updateFn);
		return;
	}
	yield* Effect.callback<void>((resumeFn) => {
		let active = true;
		const transition = document.startViewTransition({
			types: [
				"serakki-entry",
			],
			update: () => {
				if (active) updateFn();
			},
		});
		// A hidden document may skip snapshots while still committing the update.
		void transition.ready.catch(() => undefined);
		void transition.updateCallbackDone.catch((cause) => {
			if (active) resumeFn(Effect.die(cause));
		});
		void transition.finished.then(
			() => {
				if (active) resumeFn(Effect.void);
			},
			(cause) => {
				if (active) resumeFn(Effect.die(cause));
			},
		);
		return Effect.sync(() => {
			active = false;
			transition.skipTransition();
		});
	});
});
