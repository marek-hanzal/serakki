import { scheduleTask } from "@effect/atom-react";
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
