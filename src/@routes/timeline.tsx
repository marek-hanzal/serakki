import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";
import stylesheetUrl from "~/site-style/style/site.css?url";

// @PLAYTEST Review current phase metadata at Early Access; keep the playtest as project history.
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
	component: lazyRouteComponent(() => import("~/site-timeline/ui/TimelinePage"), "TimelinePage"),
});
