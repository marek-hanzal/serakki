import { createFileRoute } from "@tanstack/react-router";
import { Home } from "../home/ui/Home";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";
import homeStylesheetUrl from "../home/style/home-document.css?url";

export const Route = createFileRoute("/")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/",
			"Serakki — A world of possibilities",
			"Serakki is a cozy offline game about building your own world, trying unlikely combinations, and discovering recipes. Includes an Editor and MCP for AI agents.",
		);
		return {
			...pageHead,
			links: [
				...pageHead.links,
				{
					rel: "stylesheet",
					href: homeStylesheetUrl,
				},
			],
		};
	},
	component: HomePage,
});

function HomePage() {
	return <Home />;
}
