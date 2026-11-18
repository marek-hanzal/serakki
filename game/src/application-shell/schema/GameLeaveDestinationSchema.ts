import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";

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
			destination: z.literal("game"),
			packageId: OpaqueIdSchema,
			newGame: z.boolean().optional(),
		})
		.strict(),
]);
