import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";
import { PackTranslationEntrySchema } from "~/pack-translation/schema/PackTranslationEntrySchema";

export const PackTranslationExchangeSchema = z
	.object({
		projectId: OpaqueIdSchema,
		language: PackTranslationLanguageSchema,
		entries: z.array(
			PackTranslationEntrySchema.extend({
				ref: z
					.string()
					.min(1)
					.describe(
						"Human-readable source location; informational, never a slot identity.",
					),
			}).strict(),
		),
	})
	.strict()
	.meta({
		id: "PackTranslationExchangeSchema",
		description:
			"One complete language exchange. Import replaces that language; omitted entries remove previous translations.",
	});
export type PackTranslationExchangeSchema = typeof PackTranslationExchangeSchema;
export namespace PackTranslationExchangeSchema {
	export type Type = z.infer<PackTranslationExchangeSchema>;
}
