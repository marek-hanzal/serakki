import { z } from "zod";

/** One settled request, with resident memory and cumulative CPU from the worker. */
export const ReplySchema = z.strictObject({
	rssBytes: z.int().nonnegative(),
	cpuMs: z.number().nonnegative(),
	tickMs: z.number().nonnegative().optional(),
	jsHeapBytes: z.int().nonnegative().optional(),
	pulsedItems: z.int().nonnegative().optional(),
	world: z
		.strictObject({
			spaces: z.int().nonnegative(),
			inventories: z.int().nonnegative(),
			inventoryDepth: z.int().nonnegative(),
			items: z.int().nonnegative(),
		})
		.optional(),
});

export type ReplySchema = typeof ReplySchema;
export namespace ReplySchema {
	export type Type = z.infer<ReplySchema>;
}
