import { z } from "zod";
import { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";
import { PackTranslationEntrySchema } from "~/pack-translation/schema/PackTranslationEntrySchema";

export const PackTranslationsSchema = z
	.partialRecord(PackTranslationLanguageSchema, z.array(PackTranslationEntrySchema))
	.meta({
		id: "PackTranslationsSchema",
		description:
			"Optional per-language Serapack text. English authored definitions remain canonical and missing translations display that source.",
	});
export type PackTranslationsSchema = typeof PackTranslationsSchema;
export namespace PackTranslationsSchema {
	export type Type = z.infer<PackTranslationsSchema>;
}
