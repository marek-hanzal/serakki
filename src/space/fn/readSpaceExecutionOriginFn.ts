import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** Admission proves this reference cell usable; it never becomes an occupant or placement claim. */
export const readSpaceExecutionOriginFn = ({
	definition,
	space,
}: {
	readonly definition: SpaceSchema.Type;
	readonly space: string;
}): BoardLocationSchema.Type => ({
	scope: "board",
	space,
	position: definition.origin ?? {
		x: Math.floor(definition.width / 2),
		y: Math.floor(definition.height / 2),
	},
});
