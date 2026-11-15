import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** Canonical numeric order, shared by every engine and independent of host locale. */
export const compareRuntimeIdentityFn = (
	first: RuntimeIdSchema.Type,
	second: RuntimeIdSchema.Type,
) => {
	if (first < second) return -1;
	if (first > second) return 1;
	return 0;
};
