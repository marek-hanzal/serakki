import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/rulesets/new")({}).lazy(
	async () => {
		const { RuleSetForm } = await import("~/ruleset/ui/RuleSetForm");
		return createLazyRoute("/studio-demo/studio/$projectId/rulesets/new")({
			component: RuleSetForm,
		});
	},
);
