import { z } from "zod";
import { SizeSchema } from "../../../../../@game/src/item-location/schema/SizeSchema";
import { SimulationStepMs } from "../../../../../@game/src/simulation-time/constant/SimulationStepMs";

/** Layout of the synthetic pulse workload. Each Board also has one Inventory holder. */
export const WorldSchema = SizeSchema.extend({
	// The authored globals need distinct u32 UIDs. All Inventories reuse one definition.
	globalSpaces: z.int().positive().max(0xffff_fff0),
	itemsPerSpace: z.int().positive(),
	intervalMs: z.int().min(SimulationStepMs),
}).refine(({ width, height, itemsPerSpace }) => itemsPerSpace < width * height, {
	path: [
		"itemsPerSpace",
	],
	message: "Leave a Board cell for the Inventory holder.",
});

export type WorldSchema = typeof WorldSchema;
export namespace WorldSchema {
	export type Type = z.infer<WorldSchema>;
}
