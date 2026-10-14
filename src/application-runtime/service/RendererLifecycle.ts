import { Context, type Effect, type Scope } from "effect";
import type { RendererLifecycleError } from "~/application-runtime/error/RendererLifecycleError";

/** Host lifecycle; native close operations exist only when the selected host supplies them. */
export interface RendererLifecycle {
	readonly forceCloseFx?: Effect.Effect<void, RendererLifecycleError, never>;
	readonly requestCloseFx?: Effect.Effect<void, RendererLifecycleError, never>;
	readonly waitUntilVisibleFx: Effect.Effect<number, RendererLifecycleError, never>;
	readonly subscribeSystemPauseFx: (
		listenerFn: () => void,
	) => Effect.Effect<void, RendererLifecycleError, Scope.Scope>;
	readonly subscribeCloseFailuresFx: (
		listenerFn: (error: unknown) => void,
	) => Effect.Effect<void, RendererLifecycleError, Scope.Scope>;
}

export const RendererLifecycle = Context.Service<RendererLifecycle>("RendererLifecycle");
