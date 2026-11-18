import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { readPageHeadFn } from "~web/site-head/fn/readPageHeadFn";
import stylesheetUrl from "~web/site-style/style/site.css?url";

export const Route = createFileRoute("/credits")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/credits/",
			"Credits — Serakki",
			"The creator, tools and resources behind Serakki.",
		);
		return {
			...pageHead,
			links: [
				...pageHead.links,
				{
					rel: "stylesheet",
					href: stylesheetUrl,
				},
			],
		};
	},
	component: lazyRouteComponent(() => import("~web/site-about/ui/Credits"), "Credits"),
});
