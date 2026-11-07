import type { SpaceSchema } from "~/space/schema/SpaceSchema";

/** A copy detaches its Space-local actions and preserves their local identities. */
export const copySpaceFn = (space: SpaceSchema.Type, uid: string): SpaceSchema.Type => {
	const copy = structuredClone(space);

	return {
		...copy,
		uid,
		title: `${space.title} (copy)`,
	};
};
