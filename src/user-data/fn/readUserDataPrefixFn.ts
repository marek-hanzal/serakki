import type { IdSchema } from "~/game-value/schema/IdSchema";

/** The same exact account segment owns storage keys and signed CDN directory scope. */
export const readUserDataPrefixFn = (userId: IdSchema.Type): string | undefined =>
	userId.length > 0 && !/[^A-Za-z0-9_-]/.test(userId) ? `${userId}/` : undefined;
