import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { readPageHeadFn } from "~web/site-head/fn/readPageHeadFn";
import stylesheetUrl from "~web/site-style/style/site.css?url";

export const Route = createFileRoute("/timeline")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/timeline",
			"The story so far — Serakki",
			"Follow Serakki’s journey: the first experiments, Mini, Studio, the public playtest and tentative plans for Early Access.",
		);
		return {
			...pageHead,
			meta: [
				...pageHead.meta,
				{
					name: "robots",
					content: "index, follow",
				},
			],
			links: [
				...pageHead.links,
				{
					rel: "stylesheet",
					href: stylesheetUrl,
				},
			],
		};
	},
	component: lazyRouteComponent(
		() => import("~web/site-timeline/ui/TimelinePage"),
		"TimelinePage",
	),
});
