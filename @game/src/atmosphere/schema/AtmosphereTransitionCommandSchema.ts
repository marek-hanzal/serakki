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
				"Whole game milliseconds for the transition. Zero changes immediately and may replace a running transition.",
			),
	})
	.strict()
	.meta({
		id: "AtmosphereTransitionCommandSchema",
	});
