import type { Effect, Exit, Scope } from "effect";

/**
 * Route execution borrows a host's dynamic service boundary, never installs or disposes it.
 * Each product entry admits the required services; individual Effect programs retain their requirements.
 * Game, Studio and Web each create their own document context; `Activation` is what that document's
 * one host activation hands its `_app` routes.
 */
export interface RootContext<Activation extends RootContext.Activation = RootContext.Activation> {
	readonly documentScope: Scope.Closeable;
	readonly documentRetirementFx: Effect.Effect<void, never>;
	readonly documentActivationFx: Effect.Effect<Activation, unknown>;
	readonly rendererRuntime: {
		runSync<A, E>(effect: Effect.Effect<A, E, unknown>): A;
		runPromise<A, E>(
			effect: Effect.Effect<A, E, unknown>,
			options?: Effect.RunOptions,
		): Promise<A>;
		runPromiseExit<A, E>(
			effect: Effect.Effect<A, E, unknown>,
			options?: Effect.RunOptions,
		): Promise<Exit.Exit<A, E>>;
	};
}

export namespace RootContext {
	/** Every host activation admits the renderer runtime its `_app` routes execute in. */
	export interface Activation {
		readonly rendererRuntime: RootContext["rendererRuntime"];
	}
}
