import { z } from "zod";
import { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Flat, row-major geometry shared by every runtime instance of one definition. */
export const SpaceTopologySchema = z
	.strictObject({
		playable: z.array(z.boolean()).min(1).max(4096),
		cells: z.array(PositionSchema).min(1).max(4096),
		offsets: z.array(z.number().int().min(0).max(32768)).min(2).max(4097),
		/** Flat triples [destination, first orthogonal cell, second orthogonal cell]; 65535 marks cardinal edges. */
		edges: z.array(z.number().int().min(0).max(65535)).max(98304),
	})
	.meta({
		id: "SpaceTopologySchema",
		description:
			"Compiled playable cells and ordered neighbor spans. Occupancy, goals and paths remain live.",
	});

export type SpaceTopologySchema = typeof SpaceTopologySchema;

export namespace SpaceTopologySchema {
	export type Type = z.infer<SpaceTopologySchema>;
}
