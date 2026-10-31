import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/rulesets/$ruleSetUid/detail/")(
	{},
).lazy(async () => {
	const { createStudioProjectIdRuleSetsRuleSetUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdRuleSetsRuleSetUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/rulesets/$ruleSetUid/detail/")(
		createStudioProjectIdRuleSetsRuleSetUidDetailViewFn(
			"/studio-demo/studio/$projectId/rulesets/$ruleSetUid",
			"detail",
		),
	);
});
