import * as Atom from "effect/reactivity/Atom";
import { ProjectCatalogRemovalIntentsAtom } from "~/project-authoring/atom/ProjectCatalogRemovalIntentsAtom";
import { ProjectCatalogReadRequestAtom } from "~/project-authoring/atom/ProjectCatalogReadRequestAtom";
import { ProjectCatalogReadAtom } from "~/project-authoring/atom/ProjectCatalogReadAtom";
import { ProjectCatalogRemovalsAtom } from "~/project-authoring/atom/ProjectCatalogRemovalsAtom";

export namespace ProjectCatalogAtom {
	export type Input =
		| {
				readonly action: "refresh";
		  }
		| {
				readonly action: "delete-project";
				readonly projectId: string;
		  }
		| {
				readonly action: "dismiss-invalid-project";
				readonly root: string;
		  };
}

/** Shared repository projection; route entry and accepted mutations explicitly request a fresh read. */
export const ProjectCatalogAtom = Atom.writable(
	(get) => get(ProjectCatalogReadAtom),
	(context, input: ProjectCatalogAtom.Input) => {
		if (input.action === "refresh") {
			context.set(ProjectCatalogReadRequestAtom, {});
			return;
		}
		const removals = context.get(ProjectCatalogRemovalsAtom);
		context.set(ProjectCatalogRemovalIntentsAtom, {
			identity: {},
			deletedProjectIds:
				input.action === "delete-project"
					? new Set(removals.deletedProjectIds).add(input.projectId)
					: removals.deletedProjectIds,
			dismissedProjectRoots:
				input.action === "dismiss-invalid-project"
					? new Set(removals.dismissedProjectRoots).add(input.root)
					: removals.dismissedProjectRoots,
		});
	},
).pipe(Atom.keepAlive);
