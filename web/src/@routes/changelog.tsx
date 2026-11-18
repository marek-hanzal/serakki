import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { readPageHeadFn } from "~web/site-head/fn/readPageHeadFn";
import stylesheetUrl from "~web/site-style/style/site.css?url";

export const Route = createFileRoute("/changelog")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/changelog",
			"Changelog — Serakki",
			"Gameplay additions, changes and fixes in Serakki, Mini and Studio, explained in plain language.",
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
		() => import("~web/site-changelog/ui/ChangelogPage"),
		"ChangelogPage",
	),
});
