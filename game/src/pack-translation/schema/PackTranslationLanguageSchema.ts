import { z } from "zod";
import { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";

/** English is canonical authored source rather than a pack override. */
export const PackTranslationLanguageSchema = GameLanguageSchema.exclude([
	"en",
]).meta({
	id: "PackTranslationLanguageSchema",
	description: "A translated Serapack language; English remains the authored source.",
});
export type PackTranslationLanguageSchema = typeof PackTranslationLanguageSchema;
export namespace PackTranslationLanguageSchema {
	export type Type = z.infer<PackTranslationLanguageSchema>;
}
