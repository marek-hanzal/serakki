import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/rulesets/$ruleSetUid/form")({}).lazy(
	async () => {
		const { createStudioProjectIdRuleSetsRuleSetUidFormViewFn } = await import(
			"~/studio-entry/ui/createStudioProjectIdRuleSetsRuleSetUidFormViewFn"
		);
		return createLazyRoute("/my/studio/$projectId/rulesets/$ruleSetUid/form")(
			createStudioProjectIdRuleSetsRuleSetUidFormViewFn(
				"/my/studio/$projectId/rulesets/$ruleSetUid",
			),
		);
	},
);
