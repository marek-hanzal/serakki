import type { z } from "zod";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";

/** A copy detaches the authored Board and keeps its placements independent. */
export const copySpaceFn = (
	space: z.infer<typeof SpaceSchema>,
	uid: number,
): z.infer<typeof SpaceSchema> => {
	const copy = structuredClone(space);

	return {
		...copy,
		uid,
		title: `${space.title} (copy)`,
	};
};
