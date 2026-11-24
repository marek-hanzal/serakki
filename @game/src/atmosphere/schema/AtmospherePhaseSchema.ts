import { z } from "zod";
import { GameClock } from "~/game-time/constant/GameClock";
import { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

export const AtmospherePhaseSchema = z
	.object({
		uid: IdSchema.describe("The immutable phase identity within this Atmosphere."),
		title: TitleSchema,
		timeOfDayMs: GameTimeSchema.describe("Inclusive start of this phase in game milliseconds."),
		frame: AtmosphereLightingFrameSchema,
		blend: z
			.object({
				durationMs: z
					.int()
					.nonnegative()
					.lt(GameClock.DayMs)
					.describe(
						"Whole-scene blend from the previous appearance that finishes at this phase's start; zero changes instantly.",
					),
			})
			.strict(),
	})
	.strict()
	.meta({
		id: "AtmospherePhaseSchema",
		description:
			"A named Atmosphere phase, its start time, visual appearance and incoming blend that finishes at that start.",
	});
