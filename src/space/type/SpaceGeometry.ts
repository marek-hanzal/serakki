import type { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";
import type { SizeSchema } from "~/item-location/schema/SizeSchema";

/** Authored geometry shared by every instance of the active Space definition. */
export interface SpaceGeometry extends Readonly<SizeSchema.Type> {
	readonly mask: Readonly<SpaceMaskSchema.Type>;
}
