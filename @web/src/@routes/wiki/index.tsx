import { createFileRoute, notFound } from "@tanstack/react-router";
import { Effect } from "effect";
import { readWikiPageFx } from "~web/wiki/fx/readWikiPageFx";
import { WikiArticle } from "~web/wiki/ui/WikiArticle";

export const Route = createFileRoute("/wiki/")({
	loader: async () => {
		const document = await Effect.runPromise(readWikiPageFx("index"));
		if (document === undefined) throw notFound();
		return {
			document,
		};
	},
	head: () => ({
		meta: [
			{
				title: "Wiki — Serakki",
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
