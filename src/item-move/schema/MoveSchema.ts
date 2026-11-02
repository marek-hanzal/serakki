import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** A local movement profile; only an invoked Move Outcome advances it. */
export const MoveSchema = z
	.strictObject({
		uid: IdSchema,
		title: TitleSchema,
		weight: z
			.number()
			.int()
			.min(1)
			.max(999)
			.default(1)
			.describe("Relative chance when an automatic Move selects a new profile."),
		target: SelectorSchema.optional().describe(
			"Find the nearest reachable matching Board Item in Self's exact Space. Omission wanders to one legal neighbor.",
		),
	})
	.meta({
		id: "MoveSchema",
		description:
			"An Item-local named movement profile with automatic selection weight and an optional target selector. Its calling Line and Outcome own Conditions; it owns no timer, inputs or Outcomes.",
	});

export type MoveSchema = typeof MoveSchema;
export namespace MoveSchema {
	export type Type = z.infer<MoveSchema>;
}
