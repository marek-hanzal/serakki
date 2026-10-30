import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/rulesets/new")({}).lazy(
	async () => {
		const { RuleSetForm } = await import("~/ruleset/ui/RuleSetForm");
		return createLazyRoute("/desktop/studio/$projectId/rulesets/new")({
			component: RuleSetForm,
		});
	},
);
