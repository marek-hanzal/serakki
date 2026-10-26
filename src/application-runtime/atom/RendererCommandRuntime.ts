import { Effect, Layer, type Scope } from "effect";
import * as Atom from "effect/reactivity/Atom";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import type * as Reactivity from "effect/reactivity/Reactivity";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const runtime = Atom.runtime(Layer.effectContext(RendererRuntime.contextEffect));

export namespace RendererCommandRuntime {
	export interface Options<A> {
		readonly initialValue?: A;
		readonly reactivityKeys?:
			| ReadonlyArray<unknown>
			| Readonly<Record<string, ReadonlyArray<unknown>>>;
		readonly concurrent?: boolean;
	}
	export interface Commands<Requirements = unknown> {
		readonly atom: <A, E>(
			createFx: (
				get: Atom.AtomContext,
			) => Effect.Effect<
				A,
				E,
				Requirements | Scope.Scope | AtomRegistry.AtomRegistry | Reactivity.Reactivity
			>,
			options?: {
				readonly initialValue?: A;
				readonly uninterruptible?: boolean;
			},
		) => Atom.Atom<AsyncResult.AsyncResult<A, E>>;
		readonly fn: <A, E, Arg = void>(
			commandFx: (
				arg: Arg,
				get: Atom.FnContext,
			) => Effect.Effect<
				A,
				E,
				Requirements | Scope.Scope | AtomRegistry.AtomRegistry | Reactivity.Reactivity
			>,
			options?: Options<A>,
		) => Atom.AtomResultFn<Arg, A, E>;
	}
}

const commandFn = <A, E, Arg = void>(
	commandFx: (arg: Arg, get: Atom.FnContext) => Effect.Effect<A, E, unknown>,
	options?: RendererCommandRuntime.Options<A>,
) =>
	runtime.fn((arg: Arg, get) => {
		const command = RendererRuntime.runAtomCommandFx(Effect.suspend(() => commandFx(arg, get)));
		// Detached concurrent commands cannot borrow the replaced runner's Scope.
		return options?.concurrent ? Effect.scoped(command) : command;
	}, options);

/**
 * Atom owns registry, scheduling and command Scope; the selected process host
 * supervises execution and retires those borrowed scopes before its services.
 * This bridge exposes only the Effect operations used by renderer consumers.
 * Importing a feature still neither selects a host nor acquires its Context.
 */
export const RendererCommandRuntime = Object.freeze({
	layer: runtime.layer,
	fn: commandFn,
	atom: <A, E>(
		createFx:
			| Effect.Effect<A, E, unknown>
			| ((get: Atom.AtomContext) => Effect.Effect<A, E, unknown>),
		options?: {
			readonly initialValue?: A;
			readonly uninterruptible?: boolean;
		},
	) =>
		runtime.atom(
			(get) =>
				RendererRuntime.runAtomCommandFx(
					Effect.suspend(() =>
						typeof createFx === "function" ? createFx(get) : createFx,
					),
				),
			options,
		),
});
