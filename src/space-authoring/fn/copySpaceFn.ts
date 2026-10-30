import type { SpaceSchema } from "~/space/schema/SpaceSchema";

/** Gives a copied board a fresh identity without sharing its mutable placements. */
export const copySpaceFn = (space: SpaceSchema.Type, uid: string): SpaceSchema.Type => ({
	...structuredClone(space),
	uid,
	title: `${space.title} (copy)`,
});
