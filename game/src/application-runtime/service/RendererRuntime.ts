import {
	Context,
	Deferred,
	Effect,
	Exit,
	Fiber,
	Layer,
	ManagedRuntime,
	Option,
	Scope,
} from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererHostAlreadyInstalledError } from "~/application-runtime/error/RendererHostAlreadyInstalledError";
import { RendererHostUnavailableError } from "~/application-runtime/error/RendererHostUnavailableError";

let selectedRuntime: ManagedRuntime.ManagedRuntime<unknown, never> | undefined;
let commandLeases: Scope.Closeable | undefined;
let commandRetirementFiber: Fiber.Fiber<void, never> | undefined;
let disposalFiber: Fiber.Fiber<void, never> | undefined;
const readSelectedRuntimeFx = Effect.suspend(() =>
	selectedRuntime === undefined
		? Effect.die(new RendererHostUnavailableError())
		: Effect.succeed(selectedRuntime),
);
const disposeFx = readSelectedRuntimeFx.pipe(
	Effect.flatMap((runtime) =>
		Effect.suspend(() => {
			if (disposalFiber === undefined) {
				disposalFiber = Effect.runFork(runtime.disposeEffect);
			}
			return Fiber.join(disposalFiber);
		}),
	),
);

// Document retirement joins commands before releasing a Board; ordinary host disposal
// still interrupts its proxy fibers first, then closes this same child Scope.
const retireCommandsFx = readSelectedRuntimeFx.pipe(
	Effect.flatMap((runtime) => runtime.contextEffect),
	Effect.flatMap(() =>
		Effect.suspend(() => {
			if (commandRetirementFiber === undefined) {
				const leases = commandLeases;
				if (leases === undefined)
					return Effect.die(new Error("Renderer command Scope is unavailable."));
				commandRetirementFiber = Effect.runFork(Scope.close(leases, Exit.void));
			}
			return Fiber.join(commandRetirementFiber);
		}),
	),
);

/**
 * Stable process execution boundary, with one host admitted by its entrypoint.
 * The host's available services are dynamic here; domain programs retain their
 * precise requirements, and a missing required service fails during execution.
 * Importing this boundary or its command bridge never selects a desktop host.
 */
export const RendererRuntime = Object.freeze({
	isInstalledFn: () => selectedRuntime !== undefined,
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
							// ManagedRuntime joins its fibers before closing this Layer Scope.
							// Atom resources must then retire before the host services they borrow.
							commandLeases = Scope.forkUnsafe(scope, "parallel");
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
	runAtomCommandFx: <A, E, Requirements>(effect: Effect.Effect<A, E, Requirements>) =>
		Effect.uninterruptibleMask((restoreFx) =>
			Effect.gen(function* () {
				const runtime = yield* readSelectedRuntimeFx;
				const hostContext = yield* restoreFx(runtime.contextEffect);
				const leases = commandLeases;
				if (
					runtime.scope.state._tag === "Closed" ||
					leases === undefined ||
					leases.state._tag === "Closed"
				) {
					return yield* Effect.die(new Error("Renderer command host is disposed."));
				}
				// Atom.makeEffect supplies Scope.makeUnsafe(), a Closeable. Effect.scope
				// erases that private brand; this boundary is only for Atom executions.
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: exact upstream Atom-owned Closeable Scope
				const commandScope = (yield* Effect.scope) as Scope.Closeable;
				const context = yield* Effect.context<Requirements>();
				const lease = Scope.forkUnsafe(leases);
				const released = Deferred.makeUnsafe<void>();
				yield* Scope.addFinalizerExit(lease, (exit) =>
					Scope.close(commandScope, exit).pipe(Effect.ensuring(Deferred.await(released))),
				);
				// Scope.close marks Closed before asynchronous cleanup and a second close
				// does not join it. This first-registered finalizer acknowledges completion
				// after all command resources, including cleanup begun by Atom unmount.
				yield* Scope.addFinalizerExit(commandScope, (exit) =>
					Deferred.succeed(released, undefined).pipe(
						Effect.andThen(Scope.close(lease, exit)),
					),
				);
				// Each sequential lease joins its delegate before closing borrowed Atom resources.
				// The parent closes peer leases in parallel, preserving independent settlement.
				// Atom's exact registry, scheduler and Scope override the host Context.
				const delegate = yield* Effect.forkIn(
					restoreFx(
						Effect.provideContext(
							Effect.suspend(() =>
								leases.state._tag === "Closed"
									? Effect.die(new Error("Renderer command host is disposed."))
									: effect,
							),
							Context.merge(hostContext, context),
						),
					),
					lease,
					{
						startImmediately: true,
					},
				);
				return yield* restoreFx(Fiber.join(delegate)).pipe(
					Effect.onInterrupt(() => Fiber.interrupt(delegate)),
				);
			}),
		),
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
	retireCommandsFx,
	disposeEffect: disposeFx,
	dispose: async () => Effect.runPromise(disposeFx),
});
