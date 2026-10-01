import { Context, Effect, Layer, ManagedRuntime, Option } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererHostAlreadyInstalledError } from "~/application-runtime/error/RendererHostAlreadyInstalledError";
import { RendererHostUnavailableError } from "~/application-runtime/error/RendererHostUnavailableError";

let selectedRuntime: ManagedRuntime.ManagedRuntime<unknown, never> | undefined;
const readSelectedRuntimeFx = Effect.suspend(() =>
	selectedRuntime === undefined
		? Effect.die(new RendererHostUnavailableError())
		: Effect.succeed(selectedRuntime),
);

/**
 * Stable process execution boundary, with one host admitted by its entrypoint.
 * The host's available services are dynamic here; domain programs retain their
 * precise requirements, and a missing required service fails during execution.
 * Importing this boundary or its command bridge never selects a desktop host.
 */
export const RendererRuntime = Object.freeze({
	installFx: <Services>(hostLayer: Layer.Layer<Services, never, AtomRegistry.AtomRegistry>) =>
		Effect.suspend(() => {
			if (selectedRuntime !== undefined) {
				return Effect.fail(new RendererHostAlreadyInstalledError());
			}
			selectedRuntime = ManagedRuntime.make(
				Layer.fromBuild((memoMap, scope) =>
					Layer.buildWithMemoMap(hostLayer, memoMap, scope).pipe(
						Effect.provideService(AtomRegistry.AtomRegistry, RendererAtomRegistry),
						Effect.flatMap((context) => {
							const suppliedRegistry = Context.getOption(
								context,
								AtomRegistry.AtomRegistry,
							);
							if (
								Option.isSome(suppliedRegistry) &&
								suppliedRegistry.value !== RendererAtomRegistry
							) {
								return Effect.die(
									new Error(
										"The renderer host must use the process Atom registry.",
									),
								);
							}
							// Erases only static availability at this dynamic process edge.
							// The exact service objects, memoization and ownership Scope survive.
							return Effect.succeed(
								Context.makeUnsafe<unknown>(
									Context.add(
										context,
										AtomRegistry.AtomRegistry,
										RendererAtomRegistry,
									).mapUnsafe,
								),
							);
						}),
					),
				),
			);
			return Effect.void;
		}),
	contextEffect: readSelectedRuntimeFx.pipe(Effect.flatMap((runtime) => runtime.contextEffect)),
	get scope() {
		return Effect.runSync(readSelectedRuntimeFx).scope;
	},
	runSync: <A, E, Requirements>(effect: Effect.Effect<A, E, Requirements>) =>
		Effect.runSync(readSelectedRuntimeFx).runSync(effect),
	runSyncExit: <A, E, Requirements>(effect: Effect.Effect<A, E, Requirements>) =>
		selectedRuntime === undefined
			? Effect.runSyncExit(Effect.die(new RendererHostUnavailableError()))
			: selectedRuntime.runSyncExit(effect),
	runFork: <A, E, Requirements>(
		effect: Effect.Effect<A, E, Requirements>,
		options?: Effect.RunOptions,
	) => Effect.runSync(readSelectedRuntimeFx).runFork(effect, options),
	runPromise: async <A, E, Requirements>(
		effect: Effect.Effect<A, E, Requirements>,
		options?: Effect.RunOptions,
	) => Effect.runSync(readSelectedRuntimeFx).runPromise(effect, options),
	runPromiseExit: async <A, E, Requirements>(
		effect: Effect.Effect<A, E, Requirements>,
		options?: Effect.RunOptions,
	) =>
		selectedRuntime === undefined
			? Effect.runPromiseExit(Effect.die(new RendererHostUnavailableError()))
			: selectedRuntime.runPromiseExit(effect, options),
	disposeEffect: readSelectedRuntimeFx.pipe(Effect.flatMap((runtime) => runtime.disposeEffect)),
	dispose: async () => Effect.runSync(readSelectedRuntimeFx).dispose(),
});
