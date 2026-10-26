import { z } from "zod";
import { PackTranslationExchangeSchema } from "~/pack-translation/schema/PackTranslationExchangeSchema";

export const ImportTranslationsInputSchema = z
	.strictObject({
		revision: z.number().int().nonnegative(),
		document: PackTranslationExchangeSchema,
	})
	.meta({
		id: "urn:serakki:schema:mcp:import-translations-input",
		$id: "urn:serakki:schema:mcp:import-translations-input",
		title: "Import translations tool input",
		description:
			"A complete translation document replacing one language at an exact project revision.",
	});
export type ImportTranslationsInputSchema = typeof ImportTranslationsInputSchema;
export namespace ImportTranslationsInputSchema {
	export type Type = z.infer<ImportTranslationsInputSchema>;
}
