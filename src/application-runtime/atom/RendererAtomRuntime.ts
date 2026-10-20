import { Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";

/**
 * One process-lifetime zero-service Atom runtime for Effect-backed feature atoms.
 * Process-owned services remain in RendererRuntime.
 */
export const RendererAtomRuntime: Atom.AtomRuntime<never> = Atom.runtime(Layer.empty);
