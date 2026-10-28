import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdTemplatesTemplateUidFormSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/templates/$templateUid/form/$sectionId"
		| "/my/studio/$projectId/templates/$templateUid/form/$sectionId"
		| "/studio-demo/studio/$projectId/templates/$templateUid/form/$sectionId",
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
