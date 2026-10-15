import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdProjectFormRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/project/form"
		| "/my/studio/$projectId/project/form"
		| "/editor-demo/studio/$projectId/project/form",
) => {
	interface EditorProjectFormSearch {
		readonly avatar?: number;
		readonly space?: number;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): EditorProjectFormSearch => {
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
