import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi } from "@tanstack/react-router";
import { StudioAudioResourceDetail } from "~studio/audio-authoring/ui/StudioAudioResourceDetail";

const route = getRouteApi("/_app/studio/$projectId/sfx/$resourceUid/$sectionId");

export const StudioProjectIdSfxResourceUidSectionIdView = createClientOnlyFn(() => {
	const { resourceUid, sectionId } = route.useParams();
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
});
