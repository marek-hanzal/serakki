import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import stylesheetUrl from "~web/site-style/style/site.css?url";
import wikiStylesheetUrl from "~web/wiki/ui/wiki.css?url";

export const Route = createFileRoute("/wiki")({
	head: () => ({
		// Every wiki page opts into indexing; the document root defaults to noindex.
		meta: [
			{
				name: "robots",
				content: "index, follow",
			},
		],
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
				rel: "stylesheet",
				href: "/pagefind/pagefind-component-ui.css",
			},
			{
				rel: "describedby",
				type: "text/plain",
				href: "/wiki/llms.txt",
			},
		],
		scripts: [
			{
				type: "module",
				src: "/pagefind/pagefind-component-ui.js",
			},
		],
	}),
	component: lazyRouteComponent(() => import("~web/wiki/ui/WikiLayout"), "WikiLayout"),
});
