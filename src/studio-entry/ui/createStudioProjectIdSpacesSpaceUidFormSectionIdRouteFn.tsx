import { SpaceSectionOptions } from "~/space-authoring/constant/SpaceSectionOptions";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdSpacesSpaceUidFormSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/spaces/$spaceUid/form/$sectionId"
		| "/my/studio/$projectId/spaces/$spaceUid/form/$sectionId"
		| "/studio-demo/studio/$projectId/spaces/$spaceUid/form/$sectionId",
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
