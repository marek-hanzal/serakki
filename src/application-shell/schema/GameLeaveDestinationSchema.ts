import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const GameLeaveDestinationSchema = z.discriminatedUnion("destination", [
	z
		.object({
			destination: z.literal("about"),
		})
		.strict(),
	z
		.object({
			destination: z.literal("games"),
		})
		.strict(),
	z
		.object({
			destination: z.literal("main-menu"),
		})
		.strict(),
	z
		.object({
			destination: z.literal("settings"),
		})
		.strict(),
	z
		.object({
			destination: z.literal("game"),
			packageId: IdSchema,
			newGame: z.boolean().optional(),
		})
		.strict(),
]);

export type GameLeaveDestinationSchema = typeof GameLeaveDestinationSchema;

export namespace GameLeaveDestinationSchema {
	export type Type = z.infer<GameLeaveDestinationSchema>;
}
