import { createFileRoute, notFound } from "@tanstack/react-router";
import { Effect } from "effect";
import { readPageHeadFn } from "~web/site-head/fn/readPageHeadFn";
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
	head: ({ loaderData }) => {
		if (loaderData === undefined) return {};
		const { document } = loaderData;
		const pageHead = readPageHeadFn(
			`/wiki/${document.slug}`,
			`${document.title} — Serakki`,
			document.description,
		);
		return {
			...pageHead,
			links: [
				...pageHead.links,
				{
					rel: "alternate",
					type: "text/markdown",
					href: `/wiki/${document.slug}.md`,
				},
			],
		};
	},
	component: () => <WikiArticle {...Route.useLoaderData()} />,
});
