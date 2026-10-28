import { z } from "zod";

/** One world's position within its 24-hour cycle, expressed in game minutes. */
export const GameTimeSchema = z.number().min(0).lt(1440).multipleOf(0.0001).meta({
	id: "GameTimeSchema",
	description:
		"Game minutes since midnight, from 0 inclusive to 1440 exclusive, with four decimal places.",
});

export type GameTimeSchema = typeof GameTimeSchema;
export namespace GameTimeSchema {
	export type Type = z.infer<GameTimeSchema>;
}
