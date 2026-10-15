import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import stylesheetUrl from "~/site-style/style/site.css?url";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";
import homeStylesheetUrl from "~/site-home/style/home-document.css?url";
import { siteIdentity } from "~/site-head/config/siteIdentity";
import { readHomeStructuredDataFn } from "~/site-head/fn/readHomeStructuredDataFn";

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
					href: stylesheetUrl,
				},
				{
					rel: "stylesheet",
					href: homeStylesheetUrl,
				},
			],
		};
	},
	component: lazy(() =>
		import("~/site-home/ui/HomePage").then((module) => ({
			default: module.HomePage,
		})),
	),
});
