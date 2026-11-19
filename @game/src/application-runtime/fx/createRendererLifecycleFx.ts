import { Effect } from "effect";
import type { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererLifecycleError } from "~/application-runtime/error/RendererLifecycleError";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";

/**
 * Adapts only the pure preload contract into Effect. Renderer lifecycle callers
 * must not reach into Electron main/preload runtime modules behind this seam.
 */
export const createRendererLifecycleFx = Effect.fn("createRendererLifecycleFx")(
	(
		readApiFn: () => Pick<
			SerakkiElectronApi.Api["lifecycle"],
			| "requestCloseFn"
			| "waitUntilVisibleFn"
			| "readSimulationPauseFn"
			| "onSimulationPauseFn"
		> &
			Partial<Pick<SerakkiElectronApi.Api["lifecycle"], "onSystemPauseFn">>,
	) =>
		Effect.succeed({
			subscribeSimulationPauseFx: (listenerFn) =>
				Effect.gen(function* () {
					let revision = -1;
					const updateFn = (state: SerakkiElectronApi.SimulationPauseState) => {
						if (state.revision <= revision) return;
						revision = state.revision;
						listenerFn(state.paused);
					};
					yield* Effect.acquireRelease(
						Effect.try({
							try: () => readApiFn().onSimulationPauseFn(updateFn),
							catch: (cause) =>
								new RendererLifecycleError({
									operation: "subscribe-simulation-pause",
									cause,
								}),
						}),
						(unsubscribeFn) => Effect.sync(unsubscribeFn),
					);
					const initial = yield* Effect.tryPromise({
						try: () => readApiFn().readSimulationPauseFn(),
						catch: (cause) =>
							new RendererLifecycleError({
								operation: "subscribe-simulation-pause",
								cause,
							}),
					});
					updateFn(initial);
				}),
			subscribeSystemPauseFx: (listenerFn) =>
				Effect.acquireRelease(
					Effect.try({
						try: () => readApiFn().onSystemPauseFn?.(listenerFn),
						catch: (cause) =>
							new RendererLifecycleError({
								operation: "subscribe-system-pause",
								cause,
							}),
					}),
					(unsubscribeFn) => Effect.sync(() => unsubscribeFn?.()),
				).pipe(Effect.asVoid),
			requestCloseFx: Effect.tryPromise({
				try: () => readApiFn().requestCloseFn(),
				catch: (cause) =>
					new RendererLifecycleError({
						operation: "request-close",
						cause,
					}),
			}),
			waitUntilVisibleFx: Effect.tryPromise({
				try: () => readApiFn().waitUntilVisibleFn(),
				catch: (cause) =>
					new RendererLifecycleError({
						operation: "wait-until-visible",
						cause,
					}),
			}),
		} satisfies RendererLifecycle),
);
