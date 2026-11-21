import type { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";
import type { SizeSchema } from "~/item-location/schema/SizeSchema";
import type { SpaceTopology } from "~/space/type/SpaceTopology";

/** Authored geometry shared by every instance of the active Space definition. */
export interface SpaceGeometry extends Readonly<SizeSchema.Type> {
	readonly mask: Readonly<SpaceMaskSchema.Type>;
}

export namespace SpaceGeometry {
	/** Hot readers borrow explicit prepared data; raw authoring geometry has no hidden cache. */
	export interface Prepared extends SpaceGeometry {
		readonly topology: SpaceTopology;
	}
}
