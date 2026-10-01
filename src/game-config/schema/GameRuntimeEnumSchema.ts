import { z } from "zod";

export const GameRuntimeEnumSchema = z
	.enum([
		"game",
		"mini",
	])
	.meta({
		id: "GameRuntimeEnumSchema",
		description:
			"The application runtime required by this game. Game also accepts Mini content.",
	});

export type GameRuntimeEnumSchema = typeof GameRuntimeEnumSchema;

export namespace GameRuntimeEnumSchema {
	export type Type = z.infer<GameRuntimeEnumSchema>;
}
