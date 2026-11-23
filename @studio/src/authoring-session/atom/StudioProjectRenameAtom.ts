import * as Atom from "effect/reactivity/Atom";

/**
 * Project ID changes whose navigation has not yet arrived at the new ID, keyed by the old ID. A
 * destination still naming the old ID, such as the one a leave prompt's Save continues to, is
 * redirected to the new ID; arriving there retires the entry.
 */
export const StudioProjectRenameAtom = Atom.make<ReadonlyMap<string, string>>(new Map()).pipe(
	Atom.keepAlive,
);
