import * as Atom from "effect/reactivity/Atom";

/**
 * Project ID changes, keyed by the old ID, while the old Project's route is still current. A
 * destination still naming the old ID, such as the one a leave prompt's Save continues to, is
 * redirected to the new ID. Arriving at any Project that was not renamed, or leaving the Project
 * routes, retires every entry, so a Project that later owns the old ID again is never redirected.
 */
export const StudioProjectRenameAtom = Atom.make<ReadonlyMap<string, string>>(new Map()).pipe(
	Atom.keepAlive,
);
