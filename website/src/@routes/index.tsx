import { createFileRoute } from "@tanstack/react-router";
import { Home } from "../home/ui/Home";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/")({
	head: () =>
		readPageHeadFn(
			"/",
			"Serakki — A little world of possibilities",
			"Serakki is a cozy offline game about building a little world, trying unlikely combinations, and discovering recipes. Includes an Editor and MCP for AI agents.",
		),
	component: HomePage,
});

function HomePage() {
	return <Home />;
}
