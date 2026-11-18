import type { GameConfig } from "~/game-config/type/GameConfig";
import { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";
import type { PackTitleTranslationsSchema } from "~/pack-translation/schema/PackTitleTranslationsSchema";
import { isMatching } from "ts-pattern";

/** Catalogs project only source-valid game titles without building an Item/Line index. */
export const readPackTitleTranslationsFn = (
	config: Pick<GameConfig, "meta" | "translations">,
): PackTitleTranslationsSchema.Type => {
	const titles: PackTitleTranslationsSchema.Type = {};
	for (const language of PackTranslationLanguageSchema.options) {
		for (const entry of config.translations?.[language] ?? []) {
			if (
				isMatching(
					{
						target: {
							type: "game",
							field: "title",
						},
						value: config.meta.title,
					},
					entry,
				) &&
				entry.translation.trim().length > 0
			)
				titles[language] = entry.translation;
		}
	}
	return titles;
};
