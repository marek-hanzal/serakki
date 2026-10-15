import { match } from "ts-pattern";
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
					to: match(routeId)
						.with(
							"/my/studio/$projectId/sfx/$resourceUid/$sectionId",
							() => "/my/studio/$projectId/sfx/$resourceUid/$sectionId" as const,
						)
						.with(
							"/editor-demo/studio/$projectId/sfx/$resourceUid/$sectionId",
							() =>
								"/editor-demo/studio/$projectId/sfx/$resourceUid/$sectionId" as const,
						)
						.otherwise(
							() => "/desktop/studio/$projectId/sfx/$resourceUid/$sectionId" as const,
						),
					params: {
						...params,
						sectionId: "view",
					},
					replace: true,
				});
		},
	});
};
