import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { PackTranslationPatchSchema } from "~studio/pack-translation/schema/PackTranslationPatchSchema";

export const PatchTranslationsInputSchema = z
	.strictObject({
		token: OpaqueIdSchema,
		document: PackTranslationPatchSchema,
	})
	.meta({
		id: "urn:serakki:schema:mcp:patch-translations-input",
		$id: "urn:serakki:schema:mcp:patch-translations-input",
		title: "Patch translations tool input",
		description:
			"A nonblank translation batch merged into one language with the current project token. Omitted slots stay unchanged.",
	});
