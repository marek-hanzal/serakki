import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/rulesets/$ruleSetUid/form")(
	{},
).lazy(async () => {
	const { createStudioProjectIdRuleSetsRuleSetUidFormViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdRuleSetsRuleSetUidFormViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/rulesets/$ruleSetUid/form")(
		createStudioProjectIdRuleSetsRuleSetUidFormViewFn(
			"/desktop/studio/$projectId/rulesets/$ruleSetUid",
		),
	);
});
