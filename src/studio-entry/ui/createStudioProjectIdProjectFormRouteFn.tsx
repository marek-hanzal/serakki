import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdProjectFormRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/form"
		| "/studio-demo/studio/$projectId/project/form",
) => {
	interface StudioProjectFormSearch {
		readonly space?: string;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): StudioProjectFormSearch => {
			const space = typeof search.space === "string" ? search.space : undefined;
			return {
				...(space !== undefined && space.length > 0
					? {
							space,
						}
					: {}),
			};
		},
	});
};
