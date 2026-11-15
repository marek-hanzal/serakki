import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";

export const RuntimeInspectionInputSchema = z
	.object({
		itemId: RuntimeIdSchema.optional(),
		sections: z
			.array(
				z.enum([
					"counters",
					"position",
					"jobs",
				]),
			)
			.min(1)
			.max(3)
			.optional(),
	})
	.strict()
	.refine(({ itemId, sections }) => sections === undefined || itemId !== undefined, {
		path: [
			"itemId",
		],
		message: "Section selection requires one exact live itemId.",
	})
	.meta({
		id: "RuntimeInspectionInputSchema",
		allOf: [
			{
				if: {
					required: [
						"sections",
					],
				},
				then: {
					required: [
						"itemId",
					],
				},
			},
		],
		description:
			"Omit sections for complete runtime/ownership closure. Selected sections inspect only this exact item; jobs exclude inventory descendants. Identity is always included.",
	});
export type RuntimeInspectionInputSchema = typeof RuntimeInspectionInputSchema;
export namespace RuntimeInspectionInputSchema {
	export type Type = z.infer<RuntimeInspectionInputSchema>;
}
