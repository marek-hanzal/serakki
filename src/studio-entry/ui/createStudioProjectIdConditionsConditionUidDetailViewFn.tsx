import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { ConditionView } from "~/condition/ui/ConditionView";
export const createStudioProjectIdConditionsConditionUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/conditions/$conditionUid"
			| "/my/studio/$projectId/conditions/$conditionUid"
			| "/studio-demo/studio/$projectId/conditions/$conditionUid",
		section: "detail" | "delete" = "detail",
	) => ({
		component: () => {
			const { projectId, conditionUid } = getRouteApi(routeId).useParams();
			return (
				<ConditionView
					key={`${projectId}:${conditionUid}`}
					conditionUid={conditionUid}
					section={section}
				/>
			);
		},
	}),
);
