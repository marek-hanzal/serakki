import { z } from "zod";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Identity-owned destination choice; concrete targets and routes are never retained. */
export const MoveDestinationSchema = z
	.union([
		z.literal("wander"),
		SelectorSchema,
	])
	.meta({
		id: "MoveDestinationSchema",
	});
export type MoveDestinationSchema = typeof MoveDestinationSchema;
export namespace MoveDestinationSchema {
	export type Type = z.infer<MoveDestinationSchema>;
}
