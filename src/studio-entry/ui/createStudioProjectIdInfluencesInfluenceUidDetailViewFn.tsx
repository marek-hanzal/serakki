import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { InfluenceView } from "~/influence/ui/InfluenceView";
export const createStudioProjectIdInfluencesInfluenceUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/influences/$influenceUid"
			| "/my/studio/$projectId/influences/$influenceUid"
			| "/studio-demo/studio/$projectId/influences/$influenceUid",
		section: "detail" | "delete" = "detail",
	) => ({
		component: () => {
			const { projectId, influenceUid } = getRouteApi(routeId).useParams();
			return (
				<InfluenceView
					key={`${projectId}:${influenceUid}`}
					influenceUid={influenceUid}
					section={section}
				/>
			);
		},
	}),
);
