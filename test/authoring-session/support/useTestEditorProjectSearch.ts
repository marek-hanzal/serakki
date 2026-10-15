import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { useMemo } from "react";

import { createEditorProjectSearchFx } from "~/project-search/fx/createEditorProjectSearchFx";

export const useTestEditorProjectSearch = (
	project: Pick<ProjectPayloadSchema.Type, "config" | "resources"> | undefined,
) => {
	if (project === undefined) throw new Error("Missing test project search snapshot.");
	return useMemo(
		() => Effect.runSync(createEditorProjectSearchFx(project)),
		[
			project,
		],
	);
};
