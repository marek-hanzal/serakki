import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdTemplatesNewSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/templates/new/$sectionId"
		| "/my/studio/$projectId/templates/new/$sectionId"
		| "/studio-demo/studio/$projectId/templates/new/$sectionId",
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
