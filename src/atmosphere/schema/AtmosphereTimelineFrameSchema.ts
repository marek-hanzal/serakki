import { z } from "zod";
import { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

export const AtmosphereTimelineFrameSchema = z
	.object({
		uid: IdSchema.describe("The immutable point identity within this Atmosphere."),
		title: TitleSchema,
		time: GameTimeSchema,
		frame: AtmosphereLightingFrameSchema,
		blend: AtmosphereSweepSchema.omit({
			softness: true,
		}).extend({
			duration: GameTimeSchema.describe(
				"Game minutes leading up to this point. Zero applies the appearance at its time.",
			),
		}),
	})
	.strict()
	.meta({
		id: "AtmosphereTimelineFrameSchema",
		description: "The exact appearance at one time and the incoming blend that finishes there.",
	});

export type AtmosphereTimelineFrameSchema = typeof AtmosphereTimelineFrameSchema;
export namespace AtmosphereTimelineFrameSchema {
	export type Type = z.infer<AtmosphereTimelineFrameSchema>;
}
