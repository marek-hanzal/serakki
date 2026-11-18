import { z } from "zod";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { EngineBenchmarkInputSchema } from "./EngineBenchmarkInputSchema";
import { EngineBenchmarkResultSchema } from "./EngineBenchmarkResultSchema";

/** One finite C++ setup produces the exact continuation resumed by both measured hosts. */
export const PreparedEngineBenchmarkSchema = EngineBenchmarkInputSchema.extend({
	checkpoint: CheckpointSchema,
	metadata: EngineBenchmarkResultSchema.pick({
		spaces: true,
		items: true,
		activeOwners: true,
		currentItems: true,
		currentGeometry: true,
		backgroundHubs: true,
		hubSlots: true,
		geometry: true,
		worldHash: true,
		gameplay: true,
	}),
	cohort: z.strictObject({
		size: z.number().int().nonnegative(),
		hubs: z.number().int().nonnegative(),
	}),
});
export type PreparedEngineBenchmarkSchema = typeof PreparedEngineBenchmarkSchema;
export namespace PreparedEngineBenchmarkSchema {
	export type Type = z.infer<PreparedEngineBenchmarkSchema>;
}
