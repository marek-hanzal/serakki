import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import stylesheetUrl from "~/site-style/style/site.css?url";
import wikiStylesheetUrl from "~/wiki/ui/wiki.css?url";

export const Route = createFileRoute("/wiki")({
	head: () => ({
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
			{
				rel: "stylesheet",
				href: wikiStylesheetUrl,
			},
			{
				rel: "describedby",
				type: "text/plain",
				href: "/wiki/llms.txt",
			},
		],
	}),
	component: lazyRouteComponent(() => import("~/wiki/ui/WikiLayout"), "WikiLayout"),
});
