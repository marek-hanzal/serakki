import { createFileRoute, notFound } from "@tanstack/react-router";
import { Effect } from "effect";
import { readWikiPageFx } from "~web/wiki/fx/readWikiPageFx";
import { WikiArticle } from "~web/wiki/ui/WikiArticle";

export const Route = createFileRoute("/wiki/$")({
	loader: async ({ params }) => {
		const slug = params._splat ?? "index";
		const document = await Effect.runPromise(readWikiPageFx(slug));
		if (document === undefined) throw notFound();
		return {
			document,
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
