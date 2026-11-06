import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PackTranslationExchangeSchema } from "~/pack-translation/schema/PackTranslationExchangeSchema";

export const ImportTranslationsInputSchema = z
	.strictObject({
		token: IdSchema,
		document: PackTranslationExchangeSchema,
	})
	.meta({
		id: "urn:serakki:schema:mcp:import-translations-input",
		$id: "urn:serakki:schema:mcp:import-translations-input",
		title: "Import translations tool input",
		description:
			"A complete translation document replacing one language with the current project token.",
	});
export type ImportTranslationsInputSchema = typeof ImportTranslationsInputSchema;
export namespace ImportTranslationsInputSchema {
	export type Type = z.infer<ImportTranslationsInputSchema>;
}
