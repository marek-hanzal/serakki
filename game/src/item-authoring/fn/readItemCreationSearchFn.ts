import { IdSchema } from "~/game-value/schema/IdSchema";

export const readItemCreationSearchFn = (
	search: Record<string, unknown>,
): {
	readonly defaultTitle?: string;
	readonly resourceUid?: number;
} => ({
	defaultTitle: typeof search.defaultTitle === "string" ? search.defaultTitle : undefined,
	resourceUid: IdSchema.safeParse(search.resourceUid).data,
});
