import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { StudioAudioResourceRouteParams } from "~studio/audio-authoring/route/StudioAudioResourceRouteParams";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdSfxResourceUidSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/sfx/$resourceUid/$sectionId"
		| "/studio-demo/studio/$projectId/sfx/$resourceUid/$sectionId"
	>,
) => {
	return createFileRoute(routeId)({
		params: StudioAudioResourceRouteParams,
		beforeLoad: ({ params }) => {
			if (
				![
					"view",
					"edit",
					"delete",
				].includes(params.sectionId)
			)
				throw redirect({
					to: routeId,
					params: {
						...params,
						sectionId: "view",
					},
					replace: true,
				});
		},
	});
};
