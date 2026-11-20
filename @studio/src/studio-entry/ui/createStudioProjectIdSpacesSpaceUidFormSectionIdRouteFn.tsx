import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";
import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdSpacesSpaceUidFormSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/_app/studio/$projectId/spaces/$spaceUid/form/$sectionId"
		| "/studio-demo/studio/$projectId/spaces/$spaceUid/form/$sectionId"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (SpaceSectionOptions.some(({ value }) => value === params.sectionId)) return;
			throw Route.redirect({
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
	});
	return Route;
};
