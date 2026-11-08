import { z } from "zod";
import { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

export const AtmospherePhaseSchema = z
	.object({
		uid: IdSchema.describe("The immutable phase identity within this Atmosphere."),
		title: TitleSchema,
		time: GameTimeSchema.describe("Inclusive start of this phase in daily game minutes."),
		frame: AtmosphereLightingFrameSchema,
		blend: z
			.object({
				duration: z
					.number()
					.min(0)
					.lt(1440)
					.describe(
						"Game minutes leading up to this phase. Zero applies the appearance at its time.",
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

export type AtmospherePhaseSchema = typeof AtmospherePhaseSchema;
export namespace AtmospherePhaseSchema {
	export type Type = z.infer<AtmospherePhaseSchema>;
}
