import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi } from "@tanstack/react-router";
import { EditorAudioResourceDetail } from "~/audio-authoring/ui/EditorAudioResourceDetail";

export const createStudioProjectIdMusicResourceUidSectionIdViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/music/$resourceUid/$sectionId"
			| "/my/studio/$projectId/music/$resourceUid/$sectionId"
			| "/editor-demo/studio/$projectId/music/$resourceUid/$sectionId",
	) => {
		return {
			component: () => {
				const { resourceUid, sectionId } = getRouteApi(routeId).useParams();
				return (
					<EditorAudioResourceDetail
						key={`${resourceUid}:${sectionId}`}
						type="music"
						resourceUid={resourceUid}
						section={match(sectionId)
							.with("edit", () => "edit" as const)
							.with("delete", () => "delete" as const)
							.otherwise(() => "view" as const)}
					/>
				);
			},
		};
	},
);
