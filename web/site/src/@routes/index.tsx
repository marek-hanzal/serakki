import { createFileRoute, useLocation } from "@tanstack/react-router";
import { Home } from "../home/ui/Home";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";
import homeStylesheetUrl from "../home/style/home-document.css?url";
import { siteIdentity } from "../site-head/config/siteIdentity";
import { readHomeStructuredDataFn } from "../site-head/fn/readHomeStructuredDataFn";

export const Route = createFileRoute("/")({
	head: () => {
		const pageHead = readPageHeadFn("/", siteIdentity.homeTitle, siteIdentity.description);
		return {
			...pageHead,
			meta: [
				...pageHead.meta,
				{
					name: "robots",
					content: "max-image-preview:large",
				},
			],
			scripts: [
				{
					type: "application/ld+json",
					children: JSON.stringify(readHomeStructuredDataFn()).replaceAll("<", "\\u003c"),
				},
			],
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
	const hash = useLocation({
		select: (location) => location.hash,
	});
	return <Home hash={hash} />;
}
