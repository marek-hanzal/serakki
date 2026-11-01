import { createFileRoute, notFound } from "@tanstack/react-router";
import { Effect } from "effect";
import { readWikiPageFx } from "~/wiki/fx/readWikiPageFx";
import { WikiArticle } from "~/wiki/ui/WikiArticle";

export const Route = createFileRoute("/wiki/")({
	loader: async () => {
		const { wikiCatalog } = await import("~/wiki/constant/wikiCatalog");
		const document = wikiCatalog.documents.find((candidate) => candidate.slug === "index");
		const html = await Effect.runPromise(readWikiPageFx("index"));
		if (document === undefined || html === undefined) throw notFound();
		return {
			document,
			html,
		};
	},
	head: () => ({
		meta: [
			{
				title: "Knowledge — Serakki",
			},
		],
		links: [
			{
				rel: "alternate",
				type: "text/markdown",
				href: "/wiki/index.md",
			},
		],
	}),
	component: () => <WikiArticle {...Route.useLoaderData()} />,
});
