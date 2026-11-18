import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";

/** Autonyms keep the language choice recognizable after changing the interface language. */
export const GameLanguageOptions = [
	{
		value: "en",
		label: "English",
	},
	{
		value: "cs",
		label: "Čeština",
	},
	{
		value: "zh-Hans",
		label: "简体中文",
	},
] as const satisfies readonly {
	readonly value: GameLanguageSchema.Type;
	readonly label: string;
}[];
