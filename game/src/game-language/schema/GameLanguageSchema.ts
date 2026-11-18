import { z } from "zod";

export const GameLanguageSchema = z
	.enum([
		"en",
		"cs",
		"zh-Hans",
	])
	.meta({
		id: "GameLanguage",
		description: "A bundled language for the player-facing Game interface.",
	});
export type GameLanguageSchema = typeof GameLanguageSchema;
export namespace GameLanguageSchema {
	export type Type = z.infer<GameLanguageSchema>;
}
