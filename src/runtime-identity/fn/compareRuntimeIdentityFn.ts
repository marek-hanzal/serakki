import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Orders opaque gameplay identities by UTF-16 code units, independently of host locale. */
export const compareRuntimeIdentityFn = (first: IdSchema.Type, second: IdSchema.Type) => {
	if (first < second) return -1;
	if (first > second) return 1;
	return 0;
};
