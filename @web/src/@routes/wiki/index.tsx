import { createFileRoute, notFound } from "@tanstack/react-router";
import { Effect } from "effect";
import { readPageHeadFn } from "~web/site-head/fn/readPageHeadFn";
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
	head: ({ loaderData }) => {
		if (loaderData === undefined) return {};
		const pageHead = readPageHeadFn("/wiki", "Wiki — Serakki", loaderData.document.description);
		return {
			...pageHead,
			links: [
				...pageHead.links,
				{
					rel: "alternate",
					type: "text/markdown",
					href: "/wiki/index.md",
				},
			],
		};
	},
	component: () => <WikiArticle {...Route.useLoaderData()} />,
});
