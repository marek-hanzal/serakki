import { createFileRoute } from "@tanstack/react-router";
import { Home } from "../home/ui/Home";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";
import homeStylesheetUrl from "../home/style/home-document.css?url";
import { siteIdentity } from "../site-head/config/siteIdentity";

export const Route = createFileRoute("/")({
	head: () => {
		const pageHead = readPageHeadFn("/", siteIdentity.homeTitle, siteIdentity.description);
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
