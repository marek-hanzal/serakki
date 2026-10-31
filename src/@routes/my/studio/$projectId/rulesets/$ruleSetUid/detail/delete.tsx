import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/rulesets/$ruleSetUid/detail/delete")(
	{},
).lazy(async () => {
	const { createStudioProjectIdRuleSetsRuleSetUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdRuleSetsRuleSetUidDetailViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/rulesets/$ruleSetUid/detail/delete")(
		createStudioProjectIdRuleSetsRuleSetUidDetailViewFn(
			"/my/studio/$projectId/rulesets/$ruleSetUid",
			"delete",
		),
	);
});
