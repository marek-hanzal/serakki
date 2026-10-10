import { z } from "zod";
import { GameRuntimeEnumSchema } from "../../game-config/schema/GameRuntimeEnumSchema.ts";

export const SerakkiBuildEnvironmentSchema = z
	.object({
		SERAKKI_MODE: GameRuntimeEnumSchema.default("game"),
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
