import { EditorAudioResourceRouteParams } from "~/audio-authoring/route/EditorAudioResourceRouteParams";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdSfxResourceUidSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/sfx/$resourceUid/$sectionId"
		| "/my/studio/$projectId/sfx/$resourceUid/$sectionId"
		| "/editor-demo/studio/$projectId/sfx/$resourceUid/$sectionId",
) => {
	return createFileRoute(routeId)({
		params: EditorAudioResourceRouteParams,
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
