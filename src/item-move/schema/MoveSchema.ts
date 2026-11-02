import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** A local movement profile; only an invoked Move Outcome advances it. */
export const MoveSchema = z
	.strictObject({
		uid: IdSchema,
		title: TitleSchema,
		enable: IdSchema.describe("The local Condition required to use this Move."),
		disable: IdSchema.describe("The local Condition that vetoes this Move."),
		weight: z
			.number()
			.int()
			.min(1)
			.max(999)
			.default(1)
			.describe("Relative chance when an automatic Move selects a new eligible profile."),
		target: SelectorSchema.optional().describe(
			"Find the nearest reachable matching Board Item in Self's exact Space. Omission wanders to one legal neighbor.",
		),
	})
	.meta({
		id: "MoveSchema",
		description:
			"An Item-local named movement profile with Conditions, automatic selection weight and an optional target selector. It owns no timer, inputs or Outcomes.",
	});

export type MoveSchema = typeof MoveSchema;
export namespace MoveSchema {
	export type Type = z.infer<MoveSchema>;
}
