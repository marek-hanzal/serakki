import * as Atom from "effect/reactivity/Atom";

export const ProjectCatalogReadRequestAtom = Atom.make<object>({}).pipe(Atom.keepAlive);
