import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/desktop/studio/$projectId/rulesets/$ruleSetUid/detail/delete",
)({}).lazy(async () => {
	const { createStudioProjectIdRuleSetsRuleSetUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdRuleSetsRuleSetUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/rulesets/$ruleSetUid/detail/delete")(
		createStudioProjectIdRuleSetsRuleSetUidDetailViewFn(
			"/desktop/studio/$projectId/rulesets/$ruleSetUid",
			"delete",
		),
	);
});
