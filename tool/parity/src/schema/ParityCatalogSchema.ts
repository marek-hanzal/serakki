import { z } from "zod";

/** The core configuration facts scripts read: definitions, their Lines and Board sizes. */
export const ParityCatalogSchema = z.object({
	items: z.record(
		z.string(),
		z.object({
			uid: z.number(),
			production: z
				.object({
					lines: z.array(
						z.object({
							uid: z.number(),
						}),
					),
				})
				.optional(),
		}),
	),
	spaces: z.array(
		z.object({
			uid: z.number(),
			width: z.number(),
			height: z.number(),
		}),
	),
});
export type ParityCatalogSchema = typeof ParityCatalogSchema;
export namespace ParityCatalogSchema {
	export type Type = z.infer<ParityCatalogSchema>;
}
