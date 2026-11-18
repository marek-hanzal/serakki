import { z } from "zod";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";

export const SerakkiSaveSchema = z
	.object({
		version: GameVersionSchema,
		serakki: SerakkiVersionSchema,
		checkpoint: CheckpointSchema.refine(
			(checkpoint) => checkpoint.state.items.every((item) => item.itemHoldId === undefined),
			"A durable save cannot retain a pointer gesture hold.",
		),
	})
	.strict()
	.meta({
		id: "SerakkiSaveSchema",
		description: "A complete gameplay checkpoint with directory and writer provenance.",
	});
export type SerakkiSaveSchema = typeof SerakkiSaveSchema;
export namespace SerakkiSaveSchema {
	export type Type = z.infer<SerakkiSaveSchema>;
}
