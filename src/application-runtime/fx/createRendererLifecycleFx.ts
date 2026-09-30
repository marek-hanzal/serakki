import { Data, Effect, type Scope } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";

type RendererLifecycleOperation =
	| "force-close"
	| "request-close"
	| "wait-until-visible"
	| "subscribe-close-failures";

class RendererLifecycleError extends Data.TaggedError("RendererLifecycleError")<{
	readonly operation: RendererLifecycleOperation;
	readonly cause: unknown;
}> {
	override get message(): string {
		const causeMessage = this.cause instanceof Error ? this.cause.message : String(this.cause);
		return `Renderer lifecycle failed during ${this.operation}: ${causeMessage}`;
	}
}

/** Effect-native renderer access to the narrow Electron lifecycle capability. */
export interface RendererLifecycle {
	readonly forceCloseFx: Effect.Effect<void, RendererLifecycleError, never>;
	readonly requestCloseFx: Effect.Effect<void, RendererLifecycleError, never>;
	readonly waitUntilVisibleFx: Effect.Effect<number, RendererLifecycleError, never>;
	readonly subscribeCloseFailuresFx: (
		listenerFn: (error: unknown) => void,
	) => Effect.Effect<void, RendererLifecycleError, Scope.Scope>;
}

/**
 * Adapts only the pure preload contract into Effect. Renderer lifecycle callers
 * must not reach into Electron main/preload runtime modules behind this seam.
 */
export const createRendererLifecycleFx = Effect.fn("createRendererLifecycleFx")(
	(
		api: Pick<
			SerakkiElectronApi.Api["lifecycle"],
			"forceCloseFn" | "requestCloseFn" | "waitUntilVisibleFn" | "onCloseFailedFn"
		>,
	) =>
		Effect.succeed<RendererLifecycle>({
			subscribeCloseFailuresFx: (listenerFn) =>
				Effect.acquireRelease(
					Effect.try({
						try: () => api.onCloseFailedFn(listenerFn),
						catch: (cause) =>
							new RendererLifecycleError({
								operation: "subscribe-close-failures",
								cause,
							}),
					}),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				).pipe(Effect.asVoid),
			forceCloseFx: Effect.try({
				try: () => api.forceCloseFn(),
				catch: (cause) =>
					new RendererLifecycleError({
						operation: "force-close",
						cause,
					}),
			}),
			requestCloseFx: Effect.tryPromise({
				try: () => api.requestCloseFn(),
				catch: (cause) =>
					new RendererLifecycleError({
						operation: "request-close",
						cause,
					}),
			}),
			waitUntilVisibleFx: Effect.tryPromise({
				try: () => api.waitUntilVisibleFn(),
				catch: (cause) =>
					new RendererLifecycleError({
						operation: "wait-until-visible",
						cause,
					}),
			}),
		}),
);
