import { z } from "zod";

export const GameTimePhaseEnumSchema = z
	.enum({
		Dawn: "dawn",
		Dusk: "dusk",
		Noon: "noon",
		Midnight: "midnight",
	})
	.meta({
		id: "GameTimePhaseEnumSchema",
		description:
			"Special 90-game-minute intervals beginning at 06:00, 18:00, 12:00 and 00:00 respectively.",
	});

export type GameTimePhaseEnumSchema = typeof GameTimePhaseEnumSchema;
export namespace GameTimePhaseEnumSchema {
	export type Type = z.infer<GameTimePhaseEnumSchema>;
}
