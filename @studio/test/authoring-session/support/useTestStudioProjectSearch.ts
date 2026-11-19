import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { useMemo } from "react";

import { createStudioProjectSearchFx } from "~studio/project-search/fx/createStudioProjectSearchFx";

export const useTestStudioProjectSearch = (
	project: Pick<ProjectPayloadSchema.Type, "config" | "resources"> | undefined,
) => {
	if (project === undefined) throw new Error("Missing test project search snapshot.");
	return useMemo(
		() => Effect.runSync(createStudioProjectSearchFx(project)),
		[
			project,
		],
	);
};
