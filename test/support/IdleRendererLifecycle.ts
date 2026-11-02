import { Effect } from "effect";
import type { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

/** A visible host with no external pause or close events. */
export const IdleRendererLifecycle: RendererLifecycle = {
	waitUntilVisibleFx: Effect.succeed(0),
	subscribeSystemPauseFx: () => Effect.void,
	subscribeCloseFailuresFx: () => Effect.void,
	subscribeSimulationPauseFx: (listenerFn) =>
		Effect.sync(() =>
			listenerFn({
				system: false,
				viewport: false,
			}),
		),
};
