import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/rulesets/")({}).lazy(
	async () => {
		const { StudioRuleSets } = await import("~/ruleset/ui/StudioRuleSets");
		return createLazyRoute("/studio-demo/studio/$projectId/rulesets/")({
			component: StudioRuleSets,
		});
	},
);
