import { SpaceResetOutcomeSchema } from "./SpaceResetOutcomeSchema";
import { z } from "zod";
import { ItemOutcomeSchema } from "./ItemOutcomeSchema";
import { SpaceOutcomeSchema } from "./SpaceOutcomeSchema";
import { MoveOutcomeSchema } from "./MoveOutcomeSchema";
import { PlaylistOutcomeSchema } from "./PlaylistOutcomeSchema";
import { TimeOutcomeSchema } from "./TimeOutcomeSchema";
import { StackOutcomeSchema } from "./StackOutcomeSchema";
import { RestoreOutcomeSchema } from "./RestoreOutcomeSchema";
import { RemoveOutcomeSchema } from "./RemoveOutcomeSchema";
import { CounterOutcomeSchema } from "./CounterOutcomeSchema";
export const OutcomeSchema = z
	.union([
		CounterOutcomeSchema,
		ItemOutcomeSchema,
		MoveOutcomeSchema,
		SpaceOutcomeSchema,
		SpaceResetOutcomeSchema,
		PlaylistOutcomeSchema,
		TimeOutcomeSchema,
		StackOutcomeSchema,
		RestoreOutcomeSchema,
		RemoveOutcomeSchema,
	])
	.meta({
		id: "OutcomeSchema",
		description:
			"One authored item, counter, move, stack, restore, remove, space, space-reset, time or playlist outcome.",
	});
export type OutcomeSchema = typeof OutcomeSchema;
export namespace OutcomeSchema {
	export type Type = z.infer<OutcomeSchema>;
}
