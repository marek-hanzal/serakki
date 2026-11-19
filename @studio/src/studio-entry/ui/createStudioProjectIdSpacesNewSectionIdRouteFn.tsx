import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdSpacesNewSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/spaces/new/$sectionId"
		| "/studio-demo/studio/$projectId/spaces/new/$sectionId"
	>,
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
