import { Effect } from "effect";
import type { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

/** Web document visibility drives demo presentation and pause; browser closure stays browser-owned. */
export const createBrowserRendererLifecycleFx = () =>
	Effect.succeed({
		subscribeSimulationPauseFx: (listenerFn) =>
			Effect.acquireRelease(
				Effect.sync(() => {
					let previous: boolean | undefined;
					const updateFn = () => {
						const paused = document.visibilityState === "hidden";
						if (paused === previous) return;
						previous = paused;
						listenerFn(paused);
					};
					document.addEventListener("visibilitychange", updateFn);
					updateFn();
					return () => document.removeEventListener("visibilitychange", updateFn);
				}),
				(unsubscribeFn) => Effect.sync(unsubscribeFn),
			).pipe(Effect.asVoid),
		waitUntilVisibleFx: Effect.callback<number>((resumeFn) => {
			const onVisibleFn = () => {
				if (document.visibilityState === "hidden") return;
				document.removeEventListener("visibilitychange", onVisibleFn);
				resumeFn(Effect.succeed(performance.now()));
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
	} satisfies RendererLifecycle);
