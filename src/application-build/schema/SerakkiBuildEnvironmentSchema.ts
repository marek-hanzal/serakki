import { z } from "zod";
import { SerakkiModeEnumSchema } from "./SerakkiModeEnumSchema";

export const SerakkiBuildEnvironmentSchema = z
	.object({
		SERAKKI_MODE: SerakkiModeEnumSchema.default("game"),
		SERAKKI_GAME: z.string().default("serakki"),
	})
	.strict()
	.meta({
		id: "SerakkiBuildEnvironmentSchema",
		description:
			"Build inputs: application mode and a source directory selector, independent of Serapack metadata.",
	});

export type SerakkiBuildEnvironmentSchema = typeof SerakkiBuildEnvironmentSchema;

export namespace SerakkiBuildEnvironmentSchema {
	export type Type = z.infer<SerakkiBuildEnvironmentSchema>;
}
