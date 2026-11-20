import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { StudioAudioResourceRouteParams } from "~studio/audio-authoring/route/StudioAudioResourceRouteParams";
import { createFileRoute } from "@tanstack/react-router";

export const createStudioProjectIdSfxResourceUidSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/_app/studio/$projectId/sfx/$resourceUid/$sectionId"
		| "/studio-demo/studio/$projectId/sfx/$resourceUid/$sectionId"
	>,
) => {
	const Route = createFileRoute(routeId)({
		params: StudioAudioResourceRouteParams,
		beforeLoad: ({ params }) => {
			if (
				![
					"view",
					"edit",
					"delete",
				].includes(params.sectionId)
			)
				throw Route.redirect({
					params: {
						sectionId: "view",
					},
					replace: true,
				});
		},
	});
	return Route;
};
