import { createFileRoute } from "@tanstack/react-router";
import { AgentsOverview } from "../agents/ui/AgentsOverview";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/agents")({
	head: () =>
		readPageHeadFn(
			"/agents/",
			"Bring your agent — Serakki",
			"Connect a compatible AI agent to the Serakki Editor through MCP and work together on items, recipes, layouts, notes, and authored relationships.",
		),
	component: AgentsPage,
});

function AgentsPage() {
	return <AgentsOverview heading="h1" />;
}
