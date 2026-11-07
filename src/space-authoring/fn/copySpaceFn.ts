import type { SpaceSchema } from "~/space/schema/SpaceSchema";

/** A copy detaches the authored Board and keeps its placements independent. */
export const copySpaceFn = (space: SpaceSchema.Type, uid: string): SpaceSchema.Type => {
	const copy = structuredClone(space);

	return {
		...copy,
		uid,
		title: `${space.title} (copy)`,
	};
};
