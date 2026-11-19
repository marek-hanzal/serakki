import { z } from "zod";
import { PackTranslationExchangeSchema } from "~studio/pack-translation/schema/PackTranslationExchangeSchema";

export const PackTranslationPatchSchema = PackTranslationExchangeSchema.extend({
	entries: z
		.array(
			PackTranslationExchangeSchema.shape.entries.element.extend({
				translation: z.string().regex(/\S/, "A patch translation must not be blank."),
			}),
		)
		.min(1)
		.max(20),
}).meta({
	id: "PackTranslationPatchSchema",
	description:
		"One batch of 1–20 nonblank translations. Only supplied slots are replaced; omitted translations and other languages are preserved.",
});
