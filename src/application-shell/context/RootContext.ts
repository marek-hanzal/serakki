import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import type { QueryClient } from "@tanstack/react-query";
import type { Effect, Exit, Scope } from "effect";

/**
 * Route execution borrows a host's dynamic service boundary, never installs or disposes it.
 * Each product entry admits the required services; individual Effect programs retain their requirements.
 */
export interface RootContext {
	readonly queryClient: QueryClient;
	readonly documentScope: Scope.Closeable;
	readonly documentRetirementFx: Effect.Effect<void, never>;
	readonly cloudActivationFx: Effect.Effect<
		{
			readonly cloudAuth: BrowserAuth;
			readonly rendererRuntime: RootContext["rendererRuntime"];
		},
		unknown
	>;
	readonly editorDemoActivationFx: Effect.Effect<
		{
			readonly demoProjectId: string;
			readonly rendererRuntime: RootContext["rendererRuntime"];
		},
		unknown
	>;
	readonly desktopActivationFx: Effect.Effect<
		{
			readonly rendererRuntime: RootContext["rendererRuntime"];
		},
		unknown
	>;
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
