import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { desktopMediaQuery } from "~web/site-shell/constant/desktopMediaQuery";
import stylesheetUrl from "~web/site-style/style/site.css?url";
import { readPageHeadFn } from "~web/site-head/fn/readPageHeadFn";
import homeStylesheetUrl from "~web/site-home/style/home-document.css?url";
import { homeProductFacts } from "~web/site-home/constant/homeProductFacts";
import { readHomeStructuredDataFn } from "~web/site-head/fn/readHomeStructuredDataFn";

export const Route = createFileRoute("/")({
	// Keep one native lazy boundary so its preload acknowledges the actual page module.
	codeSplitGroupings: [],
	beforeLoad: async () => {
		if (typeof window === "undefined") return;
		const [{ LazyDesktopHome }, { LazyMobileHome }] = await Promise.all([
			import("~web/site-home/ui/LazyDesktopHome"),
			import("~web/site-home/ui/LazyMobileHome"),
		]);
		const composition = window.matchMedia(desktopMediaQuery).matches
			? LazyDesktopHome
			: LazyMobileHome;
		await composition.preload?.();
	},
	head: () => {
		const pageHead = readPageHeadFn(
			"/",
			homeProductFacts.homeTitle,
			homeProductFacts.description,
		);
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
	component: lazyRouteComponent(() => import("~web/site-home/ui/HomePage"), "HomePage"),
});
