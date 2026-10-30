import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/rulesets/")({}).lazy(async () => {
	const { StudioRuleSets } = await import("~/ruleset/ui/StudioRuleSets");
	return createLazyRoute("/desktop/studio/$projectId/rulesets/")({
		component: StudioRuleSets,
	});
});
