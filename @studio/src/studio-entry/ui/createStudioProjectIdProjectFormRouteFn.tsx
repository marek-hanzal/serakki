import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdProjectFormRouteFn = (
	routeId: StudioFileRouteId<
		"/desktop/studio/$projectId/project/form" | "/studio-demo/studio/$projectId/project/form"
	>,
) => {
	interface StudioProjectFormSearch {
		readonly space?: number;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): StudioProjectFormSearch => {
			const space = IdSchema.safeParse(search.space).data;
			return {
				...(space !== undefined
					? {
							space,
						}
					: {}),
			};
		},
	});
};
