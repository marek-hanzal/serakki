import { z } from "zod";
import { SerakkiModeEnumSchema } from "./SerakkiModeEnumSchema";

export const SerakkiBuildEnvironmentSchema = z
	.object({
		SERAKKI_MODE: SerakkiModeEnumSchema.default("game"),
	})
	.strict()
	.meta({
		id: "SerakkiBuildEnvironmentSchema",
		description:
			"Immutable application mode, independent of the bundled Serapack and its metadata.",
	});

export type SerakkiBuildEnvironmentSchema = typeof SerakkiBuildEnvironmentSchema;

export namespace SerakkiBuildEnvironmentSchema {
	export type Type = z.infer<SerakkiBuildEnvironmentSchema>;
}
