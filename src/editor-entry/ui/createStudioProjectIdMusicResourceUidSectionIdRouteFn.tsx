import { EditorAudioResourceRouteParams } from "~/audio-authoring/route/EditorAudioResourceRouteParams";
import { createFileRoute, redirect } from "@tanstack/react-router";

export const createStudioProjectIdMusicResourceUidSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/music/$resourceUid/$sectionId"
		| "/my/studio/$projectId/music/$resourceUid/$sectionId"
		| "/editor-demo/studio/$projectId/music/$resourceUid/$sectionId",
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
