import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi } from "@tanstack/react-router";
import { StudioAudioResourceDetail } from "~studio/audio-authoring/ui/StudioAudioResourceDetail";

export const createStudioProjectIdSfxResourceUidSectionIdViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/sfx/$resourceUid/$sectionId"
			| "/studio-demo/studio/$projectId/sfx/$resourceUid/$sectionId"
		>,
	) => {
		return {
			component: () => {
				const { resourceUid, sectionId } = getRouteApi(routeId).useParams();
				return (
					<StudioAudioResourceDetail
						key={`${resourceUid}:${sectionId}`}
						type="sfx"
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
