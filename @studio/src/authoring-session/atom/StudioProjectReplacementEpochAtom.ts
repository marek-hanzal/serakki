import * as Atom from "effect/reactivity/Atom";

/** Retains replacement identity across routes, including keepAlive Build artifacts. */
export const StudioProjectReplacementEpochAtom = Atom.family((_projectId: string) =>
	Atom.make(0).pipe(Atom.keepAlive),
);
