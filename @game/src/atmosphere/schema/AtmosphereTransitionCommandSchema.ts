import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { GameClock } from "~/game-time/constant/GameClock";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const AtmosphereTransitionCommandSchema = z
	.object({
		space: RuntimeIdSchema,
		atmosphereUid: IdSchema,
		durationMs: z
			.int()
			.nonnegative()
			.max(GameClock.DayMs)
			.describe(
				"Transition length in whole game milliseconds, at most one game day, with its front travelling left to right; zero changes immediately and may replace a running transition.",
			),
	})
	.strict()
	.meta({
		id: "AtmosphereTransitionCommandSchema",
	});
