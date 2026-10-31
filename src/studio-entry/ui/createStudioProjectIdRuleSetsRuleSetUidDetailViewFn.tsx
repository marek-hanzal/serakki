import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { RuleSetView } from "~/ruleset/ui/RuleSetView";
export const createStudioProjectIdRuleSetsRuleSetUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/rulesets/$ruleSetUid"
			| "/my/studio/$projectId/rulesets/$ruleSetUid"
			| "/studio-demo/studio/$projectId/rulesets/$ruleSetUid",
		section: "detail" | "delete" = "detail",
	) => ({
		component: () => {
			const { projectId, ruleSetUid } = getRouteApi(routeId).useParams();
			return (
				<RuleSetView
					key={`${projectId}:${ruleSetUid}`}
					ruleSetUid={ruleSetUid}
					section={section}
				/>
			);
		},
	}),
);
