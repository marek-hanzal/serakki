import * as Atom from "effect/reactivity/Atom";
import { ProjectCatalogReadRequestAtom } from "~studio/project-authoring/atom/ProjectCatalogReadRequestAtom";
import { ProjectCatalogReadAtom } from "~studio/project-authoring/atom/ProjectCatalogReadAtom";

export namespace ProjectCatalogAtom {
	export interface Input {
		readonly action: "refresh";
	}
}

/**
 * Shared repository projection; explicit refresh and accepted mutations request fresh reads.
 * A removed project stays listed until the next successful read publishes the new catalogue.
 */
export const ProjectCatalogAtom = Atom.writable(
	(get) => get(ProjectCatalogReadAtom),
	(context, _input: ProjectCatalogAtom.Input) => {
		context.set(ProjectCatalogReadRequestAtom, {});
	},
).pipe(Atom.keepAlive);
