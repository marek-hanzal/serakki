import { z } from "zod";
import { PackTranslationTargetSchema } from "~/pack-translation/schema/PackTranslationTargetSchema";

export const PackTranslationEntrySchema = z
	.object({
		target: PackTranslationTargetSchema,
		value: z
			.string()
			.describe("The exact English source captured while translating this slot."),
		translation: z.string().describe("The translated text; an empty value retains English."),
	})
	.strict()
	.meta({
		id: "PackTranslationEntrySchema",
		description:
			"A source-pinned translation. Stale or removed source slots remain inert until the language is replaced by import.",
	});
export type PackTranslationEntrySchema = typeof PackTranslationEntrySchema;
export namespace PackTranslationEntrySchema {
	export type Type = z.infer<PackTranslationEntrySchema>;
}
