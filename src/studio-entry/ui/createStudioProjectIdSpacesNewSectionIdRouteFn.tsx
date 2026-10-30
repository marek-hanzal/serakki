import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdSpacesNewSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/spaces/new/$sectionId"
		| "/my/studio/$projectId/spaces/new/$sectionId"
		| "/studio-demo/studio/$projectId/spaces/new/$sectionId",
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (
				[
					"general",
					"board",
					"atmosphere",
				].includes(params.sectionId)
			)
				return;
			throw redirect({
				to: routeId,
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
	});
};
