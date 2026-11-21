import { z } from "zod";
import { GameClock } from "~/game-time/constant/GameClock";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** In-flight transition between Atmospheres. State and Board view carry the same whole game milliseconds. */
export const AtmosphereTransitionStateSchema = z
	.strictObject({
		fromAtmosphereUid: IdSchema,
		durationMs: z.int().positive().max(GameClock.DayMs),
		elapsedMs: z.int().nonnegative(),
	})
	.refine((value) => value.elapsedMs < value.durationMs, {
		message: "A completed Atmosphere transition must be settled.",
	});
