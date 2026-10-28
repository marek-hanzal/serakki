import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";

/** A reusable authored environment; Templates own its assignment. */
export const AtmosphereSchema = z
	.object({
		uid: IdSchema.describe("The immutable identity of this Atmosphere."),
		title: TitleSchema,
	})
	.strict()
	.meta({
		id: "AtmosphereSchema",
		description: "A standalone named environment referenced by Board Templates.",
	});

export type AtmosphereSchema = typeof AtmosphereSchema;

export namespace AtmosphereSchema {
	export type Type = z.infer<AtmosphereSchema>;
}
