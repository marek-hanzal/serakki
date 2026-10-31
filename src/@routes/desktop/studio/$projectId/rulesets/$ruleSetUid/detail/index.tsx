import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/rulesets/$ruleSetUid/detail/")(
	{},
).lazy(async () => {
	const { createStudioProjectIdRuleSetsRuleSetUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdRuleSetsRuleSetUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/rulesets/$ruleSetUid/detail/")(
		createStudioProjectIdRuleSetsRuleSetUidDetailViewFn(
			"/desktop/studio/$projectId/rulesets/$ruleSetUid",
			"detail",
		),
	);
});
