import { createFileRoute } from "@tanstack/react-router";
import { Home } from "../home/ui/Home";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";
import homeStylesheetUrl from "../home/style/home-document.css?url";

export const Route = createFileRoute("/")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/",
			"Serakki — A world of possibilities",
			"An offline world of unlikely combinations. Try Serakki Mini, a free desktop player for a compact Serakki experience and community worlds. Make your own with the full game and Editor.",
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
