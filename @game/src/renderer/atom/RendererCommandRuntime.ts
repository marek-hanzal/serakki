import { Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";

const runtime = Atom.runtime(Layer.effectContext(RendererRuntime.contextEffect));

export namespace RendererCommandRuntime {
	export interface Options {
		readonly concurrent?: boolean;
	}
}

const commandFn = <A, E, Arg = void>(
	commandFx: (arg: Arg, get: Atom.FnContext) => Effect.Effect<A, E, unknown>,
	options?: RendererCommandRuntime.Options,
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
	fn: commandFn,
	atom: <A, E>(
		createFx:
			| Effect.Effect<A, E, unknown>
			| ((get: Atom.AtomContext) => Effect.Effect<A, E, unknown>),
		options?: {
			readonly initialValue?: A;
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
