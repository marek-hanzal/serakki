import { z } from "zod";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { PackTranslationPatchSchema } from "~/pack-translation/schema/PackTranslationPatchSchema";

export const PatchTranslationsInputSchema = z
	.strictObject({
		revision: NonNegativeIntegerSchema,
		document: PackTranslationPatchSchema,
	})
	.meta({
		id: "urn:serakki:schema:mcp:patch-translations-input",
		$id: "urn:serakki:schema:mcp:patch-translations-input",
		title: "Patch translations tool input",
		description:
			"A nonblank translation batch merged into one language at an exact project revision. Omitted slots stay unchanged.",
	});
export type PatchTranslationsInputSchema = typeof PatchTranslationsInputSchema;
export namespace PatchTranslationsInputSchema {
	export type Type = z.infer<PatchTranslationsInputSchema>;
}
