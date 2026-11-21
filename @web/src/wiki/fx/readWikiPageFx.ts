import { Effect } from "effect";
import navigation from "../../../../wiki/navigation.json";
import type { WikiDocument } from "../type/WikiDocument";

const pages = import.meta.glob<{
	readonly toc: WikiDocument["toc"];
}>("../../../../wiki/**/*.md");

const descriptionBySlug = new Map(
	navigation.flatMap(({ groups }) =>
		groups.flatMap(({ pages }) => pages.map(({ slug, description }) => [slug, description] as const)),
	),
);

export const readWikiPageFx = Effect.fn("readWikiPageFx")(
	(slug: string): Effect.Effect<WikiDocument | undefined> => {
		const loadPageFn = pages[`../../../../wiki/${slug}.md`];
		return loadPageFn === undefined
			? Effect.succeed(undefined)
			: Effect.promise(loadPageFn).pipe(
					Effect.map(({ toc }) => {
						const title = toc[0]?.value ?? slug;
						return {
							slug,
							title,
							description: descriptionBySlug.get(slug) ?? title,
							toc,
						};
					}),
				);
	},
);
