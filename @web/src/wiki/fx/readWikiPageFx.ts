import { Effect } from "effect";

const pages = import.meta.glob<string>(
	[
		"../../../../wiki/**/*.md",
		"!../../../../wiki/_internal/**",
	],
	{
		query: "?wiki-html",
		import: "default",
	},
);

export const readWikiPageFx = Effect.fn("readWikiPageFx")(
	(slug: string): Effect.Effect<string | undefined> => {
		const loadHtmlFn = pages[`../../../../wiki/${slug}.md`];
		return loadHtmlFn === undefined ? Effect.succeed(undefined) : Effect.promise(loadHtmlFn);
	},
);
