import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdProjectFormRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/form"
		| "/my/studio/$projectId/project/form"
		| "/studio-demo/studio/$projectId/project/form",
) => {
	interface StudioProjectFormSearch {
		readonly avatar?: number;
		readonly space?: string;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): StudioProjectFormSearch => {
			const avatar = typeof search.avatar === "number" ? search.avatar : Number.NaN;
			const space = typeof search.space === "string" ? search.space : undefined;
			return {
				...(Number.isInteger(avatar) && avatar >= 0
					? {
							avatar,
						}
					: {}),
				...(space !== undefined && space.length > 0
					? {
							space,
						}
					: {}),
			};
		},
	});
};
