import { z } from "zod";

/** A settled request. Sample details describe one fixed Item and its worker process. */
export const ReplySchema = z.strictObject({
	rssBytes: z.int().nonnegative(),
	cpuMs: z.number().nonnegative(),
	tickMs: z.number().nonnegative().optional(),
	world: z
		.strictObject({
			spaces: z.int().positive(),
			items: z.int().positive(),
		})
		.optional(),
	sample: z
		.strictObject({
			revision: z.int().positive(),
			heapUsedBytes: z.int().nonnegative(),
			externalBytes: z.int().nonnegative(),
		})
		.optional(),
});

export type ReplySchema = typeof ReplySchema;
export namespace ReplySchema {
	export type Type = z.infer<ReplySchema>;
}
