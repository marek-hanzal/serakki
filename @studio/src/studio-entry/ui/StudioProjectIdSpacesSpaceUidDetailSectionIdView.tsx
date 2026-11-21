import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi } from "@tanstack/react-router";
import { SpaceDetail } from "~studio/space-authoring/ui/SpaceDetail";

const route = getRouteApi("/_app/studio/$projectId/spaces/$spaceUid/detail/$sectionId");

export const StudioProjectIdSpacesSpaceUidDetailSectionIdView = createClientOnlyFn(() => {
	const { spaceUid, sectionId } = route.useParams();
	return (
		<SpaceDetail
			key={spaceUid}
			spaceUid={spaceUid}
			section={match(sectionId)
				.with("board", () => "board" as const)
				.with("atmosphere", () => "atmosphere" as const)
				.with("delete", () => "delete" as const)
				.otherwise(() => "general" as const)}
		/>
	);
});
