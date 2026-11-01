import { createFileRoute, notFound } from "@tanstack/react-router";
import { Effect } from "effect";
import { readWikiPageFx } from "~/wiki/fx/readWikiPageFx";
import { WikiArticle } from "~/wiki/ui/WikiArticle";

export const Route = createFileRoute("/wiki/$")({
	loader: async ({ params }) => {
		const { wikiCatalog } = await import("~/wiki/constant/wikiCatalog");
		const slug = params._splat ?? "index";
		const document = wikiCatalog.documents.find((candidate) => candidate.slug === slug);
		if (document === undefined) throw notFound();
		const html = await Effect.runPromise(readWikiPageFx(slug));
		if (html === undefined) throw notFound();
		return {
			document,
			html,
		};
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: `${loaderData?.document.title ?? "Knowledge"} — Serakki`,
			},
		],
		links:
			loaderData === undefined
				? []
				: [
						{
							rel: "alternate",
							type: "text/markdown",
							href: `/wiki/${loaderData.document.slug}.md`,
						},
					],
	}),
	component: () => <WikiArticle {...Route.useLoaderData()} />,
});
