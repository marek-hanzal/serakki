import { Effect } from "effect";
import type { WikiDocument } from "../type/WikiDocument";

const pages = import.meta.glob<{
	readonly toc: WikiDocument["toc"];
}>([
	"../../../../wiki/**/*.md",
	"!../../../../wiki/_internal/**",
]);

export const readWikiPageFx = Effect.fn("readWikiPageFx")(
	(slug: string): Effect.Effect<WikiDocument | undefined> => {
		const loadPageFn = pages[`../../../../wiki/${slug}.md`];
		return loadPageFn === undefined
			? Effect.succeed(undefined)
			: Effect.promise(loadPageFn).pipe(
					Effect.map(({ toc }) => ({
						slug,
						title: toc[0]?.value ?? slug,
						toc,
					})),
				);
	},
);
