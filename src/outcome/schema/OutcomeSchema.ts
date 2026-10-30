import { SpaceResetOutcomeSchema } from "./SpaceResetOutcomeSchema";
import { z } from "zod";
import { ItemOutcomeSchema } from "./ItemOutcomeSchema";
import { SpaceOutcomeSchema } from "./SpaceOutcomeSchema";
import { MoveOutcomeSchema } from "./MoveOutcomeSchema";
import { PlaylistOutcomeSchema } from "./PlaylistOutcomeSchema";
import { StackOutcomeSchema } from "./StackOutcomeSchema";
import { RestoreOutcomeSchema } from "./RestoreOutcomeSchema";
export const OutcomeSchema = z
	.union([
		ItemOutcomeSchema,
		MoveOutcomeSchema,
		SpaceOutcomeSchema,
		SpaceResetOutcomeSchema,
		PlaylistOutcomeSchema,
		StackOutcomeSchema,
		RestoreOutcomeSchema,
	])
	.meta({
		id: "OutcomeSchema",
		description:
			"One authored item, move, stack, restore, space, space-reset or playlist outcome.",
	});
export type OutcomeSchema = typeof OutcomeSchema;
export namespace OutcomeSchema {
	export type Type = z.infer<OutcomeSchema>;
}
