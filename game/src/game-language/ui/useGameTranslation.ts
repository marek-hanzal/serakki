import { useContext, useMemo } from "react";
import { GameLanguageContext } from "~/game-language/ui/GameLanguageContext";
import bundledTranslations from "../translations.json";

const translations: {
	readonly [language: string]:
		| {
				readonly [key: string]: string | undefined;
		  }
		| undefined;
} = bundledTranslations;

/** Bundled JSON is imported once. Missing language or key returns that exact input key. */
export const useGameTranslation = () => {
	const language = useContext(GameLanguageContext);
	return useMemo(() => {
		const dictionary = Object.hasOwn(translations, language)
			? translations[language]
			: undefined;
		return {
			language,
			translate: (key: string): string =>
				dictionary !== undefined && Object.hasOwn(dictionary, key)
					? (dictionary[key] ?? key)
					: key,
		};
	}, [
		language,
	]);
};
