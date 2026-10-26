import { z } from "zod";
import { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";

export const PackTitleTranslationsSchema = z
	.partialRecord(PackTranslationLanguageSchema, z.string().min(1))
	.meta({
		id: "PackTitleTranslationsSchema",
		description:
			"Current source-matched game titles projected for player catalogs without loading the pack.",
	});
export type PackTitleTranslationsSchema = typeof PackTitleTranslationsSchema;
export namespace PackTitleTranslationsSchema {
	export type Type = z.infer<PackTitleTranslationsSchema>;
}
