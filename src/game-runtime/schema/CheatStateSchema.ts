import { z } from "zod";

/** Cheat provenance and Speed up option owned by one exact Game runtime and save. */
export const CheatStateSchema = z
	.object({
		everEnabled: z
			.boolean()
			.describe("Whether Cheat mode has ever been enabled for this exact save."),
		speedUpGameplay: z
			.boolean()
			.describe(
				"Whether simulation runs at the fixed application speed-up multiplier while cheats are enabled.",
			),
	})
	.strict()
	.meta({
		id: "CheatStateSchema",
		description:
			"Cheat provenance and Speed up option owned by one exact Game runtime and save.",
	});

export type CheatStateSchema = typeof CheatStateSchema;

export namespace CheatStateSchema {
	export type Type = z.infer<CheatStateSchema>;
}
