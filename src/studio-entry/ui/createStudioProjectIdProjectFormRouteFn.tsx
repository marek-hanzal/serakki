import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdProjectFormRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/form"
		| "/my/studio/$projectId/project/form"
		| "/studio-demo/studio/$projectId/project/form",
) => {
	interface StudioProjectFormSearch {
		readonly avatar?: number;
		readonly space?: number;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): StudioProjectFormSearch => {
			const avatar = typeof search.avatar === "number" ? search.avatar : Number.NaN;
			const space = typeof search.space === "number" ? search.space : Number.NaN;
			return {
				...(Number.isInteger(avatar) && avatar >= 0
					? {
							avatar,
						}
					: {}),
				...(Number.isSafeInteger(space) && space >= 0
					? {
							space,
						}
					: {}),
			};
		},
	});
};
