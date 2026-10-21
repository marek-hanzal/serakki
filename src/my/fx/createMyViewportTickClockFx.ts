import { Effect } from "effect";
import { MyViewportMinimumWidth } from "~/my/constant/MyViewportMinimumWidth";

/** Excludes narrow-window time without changing Game Menu or Studio Manual playback intent. */
export const createMyViewportTickClockFx = Effect.fn("createMyViewportTickClockFx")(function* () {
	let suspendedAt = window.innerWidth < MyViewportMinimumWidth ? performance.now() : undefined;
	let excludedMs = 0;
	let active = true;
	const onResizeFn = () => {
		if (!active) return;
		if (window.innerWidth < MyViewportMinimumWidth) {
			suspendedAt ??= performance.now();
		} else if (suspendedAt !== undefined) {
			excludedMs += performance.now() - suspendedAt;
			suspendedAt = undefined;
		}
	};
	yield* Effect.acquireRelease(
		Effect.sync(() => window.addEventListener("resize", onResizeFn)),
		() =>
			Effect.sync(() => {
				active = false;
				window.removeEventListener("resize", onResizeFn);
			}),
	);
	// This read stays synchronous: a hidden viewport must never block session disposal or saves.
	return Effect.sync(() => {
		// A Tick may observe the resized window before the browser delivers its resize callback.
		onResizeFn();
		return (suspendedAt ?? performance.now()) - excludedMs;
	});
});
