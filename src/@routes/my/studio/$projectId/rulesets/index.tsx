import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/rulesets/")({}).lazy(async () => {
	const { StudioRuleSets } = await import("~/ruleset/ui/StudioRuleSets");
	return createLazyRoute("/my/studio/$projectId/rulesets/")({
		component: StudioRuleSets,
	});
});
