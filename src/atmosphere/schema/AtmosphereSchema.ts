import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

/** A reusable authored environment; Spaces own its assignment. */
export const AtmosphereSchema = z
	.object({
		uid: IdSchema.describe("The immutable identity of this Atmosphere."),
		title: TitleSchema,
		lighting: AtmosphereLightingSchema,
	})
	.strict()
	.meta({
		id: "AtmosphereSchema",
		description:
			"A standalone named environment referenced by Board Spaces and explicit time-fact Rules.",
	});

export type AtmosphereSchema = typeof AtmosphereSchema;

export namespace AtmosphereSchema {
	export type Type = z.infer<AtmosphereSchema>;
}
