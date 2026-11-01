import { SpaceSectionOptions } from "~/space-authoring/constant/SpaceSectionOptions";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdSpacesNewSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/spaces/new/$sectionId"
		| "/my/studio/$projectId/spaces/new/$sectionId"
		| "/studio-demo/studio/$projectId/spaces/new/$sectionId",
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (SpaceSectionOptions.some(({ value }) => value === params.sectionId)) return;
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
