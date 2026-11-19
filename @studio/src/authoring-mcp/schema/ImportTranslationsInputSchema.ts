import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { PackTranslationExchangeSchema } from "~studio/pack-translation/schema/PackTranslationExchangeSchema";

export const ImportTranslationsInputSchema = z
	.strictObject({
		token: OpaqueIdSchema,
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
