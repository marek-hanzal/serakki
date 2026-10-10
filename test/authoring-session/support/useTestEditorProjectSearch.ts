import { Effect } from "effect";
import { useMemo } from "react";
import type { Project } from "~/project-authoring/type/Project";
import { createEditorProjectSearchFx } from "~/project-search/fx/createEditorProjectSearchFx";

export const useTestEditorProjectSearch = (
	project: Pick<Project, "config" | "resources"> | undefined,
) => {
	if (project === undefined) throw new Error("Missing test project search snapshot.");
	return useMemo(
		() => Effect.runSync(createEditorProjectSearchFx(project)),
		[
			project,
		],
	);
};
