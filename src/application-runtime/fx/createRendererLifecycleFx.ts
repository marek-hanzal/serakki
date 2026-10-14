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
			| "forceCloseFn"
			| "requestCloseFn"
			| "waitUntilVisibleFn"
			| "onCloseFailedFn"
			| "onSystemPauseFn"
		>,
	) =>
		Effect.succeed({
			subscribeSystemPauseFx: (listenerFn) =>
				Effect.acquireRelease(
					Effect.try({
						try: () => readApiFn().onSystemPauseFn(listenerFn),
						catch: (cause) =>
							new RendererLifecycleError({
								operation: "subscribe-system-pause",
								cause,
							}),
					}),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				).pipe(Effect.asVoid),
			subscribeCloseFailuresFx: (listenerFn) =>
				Effect.acquireRelease(
					Effect.try({
						try: () => readApiFn().onCloseFailedFn(listenerFn),
						catch: (cause) =>
							new RendererLifecycleError({
								operation: "subscribe-close-failures",
								cause,
							}),
					}),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				).pipe(Effect.asVoid),
			forceCloseFx: Effect.try({
				try: () => readApiFn().forceCloseFn(),
				catch: (cause) =>
					new RendererLifecycleError({
						operation: "force-close",
						cause,
					}),
			}),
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
