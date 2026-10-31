import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/rulesets/$ruleSetUid/form")(
	{},
).lazy(async () => {
	const { createStudioProjectIdRuleSetsRuleSetUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdRuleSetsRuleSetUidFormViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/rulesets/$ruleSetUid/form")(
		createStudioProjectIdRuleSetsRuleSetUidFormViewFn(
			"/studio-demo/studio/$projectId/rulesets/$ruleSetUid",
		),
	);
});
