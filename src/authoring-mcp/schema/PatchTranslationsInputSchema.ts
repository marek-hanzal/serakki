import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PackTranslationPatchSchema } from "~/pack-translation/schema/PackTranslationPatchSchema";

export const PatchTranslationsInputSchema = z
	.strictObject({
		token: IdSchema,
		document: PackTranslationPatchSchema,
	})
	.meta({
		id: "urn:serakki:schema:mcp:patch-translations-input",
		$id: "urn:serakki:schema:mcp:patch-translations-input",
		title: "Patch translations tool input",
		description:
			"A nonblank translation batch merged into one language with the current project token. Omitted slots stay unchanged.",
	});
export type PatchTranslationsInputSchema = typeof PatchTranslationsInputSchema;
export namespace PatchTranslationsInputSchema {
	export type Type = z.infer<PatchTranslationsInputSchema>;
}
