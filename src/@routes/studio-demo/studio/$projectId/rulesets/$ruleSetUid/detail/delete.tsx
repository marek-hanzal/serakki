import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/rulesets/$ruleSetUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdRuleSetsRuleSetUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdRuleSetsRuleSetUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/rulesets/$ruleSetUid/detail/delete")(
		createStudioProjectIdRuleSetsRuleSetUidDetailViewFn(
			"/studio-demo/studio/$projectId/rulesets/$ruleSetUid",
			"delete",
		),
	);
});
