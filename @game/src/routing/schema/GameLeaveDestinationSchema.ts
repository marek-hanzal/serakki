import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";

export const GameLeaveDestinationSchema = z.discriminatedUnion("destination", [
	z
		.object({
			destination: z.enum([
				"about",
				"games",
				"main-menu",
			]),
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
