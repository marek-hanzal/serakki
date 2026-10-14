import { Effect } from "effect";
import type { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

/** Browser visibility drives presentation and pause; closing the browser remains an OS action. */
export const createBrowserRendererLifecycleFx = Effect.succeed({
	waitUntilVisibleFx: Effect.callback<number>((resumeFn) => {
		const onVisibleFn = () => {
			if (document.visibilityState !== "hidden") resumeFn(Effect.succeed(performance.now()));
		};
		document.addEventListener("visibilitychange", onVisibleFn);
		onVisibleFn();
		return Effect.sync(() => document.removeEventListener("visibilitychange", onVisibleFn));
	}),
	subscribeSystemPauseFx: (listenerFn) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const onHiddenFn = () => {
					if (document.visibilityState === "hidden") listenerFn();
				};
				document.addEventListener("visibilitychange", onHiddenFn);
				return () => document.removeEventListener("visibilitychange", onHiddenFn);
			}),
			(unsubscribeFn) => Effect.sync(unsubscribeFn),
		).pipe(Effect.asVoid),
	subscribeCloseFailuresFx: () => Effect.void,
} satisfies RendererLifecycle);
