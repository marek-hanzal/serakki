import * as Atom from "effect/reactivity/Atom";
import { ProjectCatalogEmptyRemovals } from "~studio/project-authoring/constant/ProjectCatalogEmptyRemovals";

export const ProjectCatalogRemovalIntentsAtom = Atom.make(ProjectCatalogEmptyRemovals).pipe(
	Atom.keepAlive,
);
