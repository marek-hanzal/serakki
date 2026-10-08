import { scheduleTask } from "@effect/atom-react";
import { Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

/**
 * One process-lifetime registry for every React-visible renderer Atom.
 * Serakki deliberately does not preserve application state across HMR.
 * The React binding's 400ms idle grace preserves resources across brief remounts;
 * command owners explicitly select keepAlive or immediate release where required.
 */
export const RendererAtomRegistry = AtomRegistry.make({
	defaultIdleTTL: 400,
	scheduleTask,
});

/**
 * One process-lifetime zero-service Atom runtime for Effect-backed feature atoms.
 * Process-owned services remain in RendererRuntime.
 */
export const RendererAtomRuntime: Atom.AtomRuntime<never> = Atom.runtime(Layer.empty);
