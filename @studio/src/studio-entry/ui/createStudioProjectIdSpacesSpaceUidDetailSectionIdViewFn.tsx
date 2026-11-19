import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi } from "@tanstack/react-router";
import { SpaceDetail } from "~studio/space-authoring/ui/SpaceDetail";

export const createStudioProjectIdSpacesSpaceUidDetailSectionIdViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/spaces/$spaceUid/detail/$sectionId"
			| "/studio-demo/studio/$projectId/spaces/$spaceUid/detail/$sectionId"
		>,
	) => {
		return {
			component: () => {
				const { spaceUid, sectionId } = getRouteApi(routeId).useParams();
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
			},
		};
	},
);
