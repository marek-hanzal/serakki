import { SpaceResetOutcomeSchema } from "./SpaceResetOutcomeSchema";
import { OrderOutcomeSchema } from "./OrderOutcomeSchema";
import { AtmosphereOutcomeSchema } from "./AtmosphereOutcomeSchema";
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
import { ReplaceOutcomeSchema } from "./ReplaceOutcomeSchema";
export const OutcomeSchema = z
	.union([
		CounterOutcomeSchema,
		OrderOutcomeSchema,
		ItemOutcomeSchema,
		MoveOutcomeSchema,
		SpaceOutcomeSchema,
		SpaceResetOutcomeSchema,
		PlaylistOutcomeSchema,
		AtmosphereOutcomeSchema,
		TimeOutcomeSchema,
		StackOutcomeSchema,
		RestoreOutcomeSchema,
		RemoveOutcomeSchema,
		ReplaceOutcomeSchema,
	])
	.meta({
		id: "OutcomeSchema",
		description:
			"One authored item, counter, order, move, stack, restore, remove, replace, space, space-reset, time, atmosphere or playlist outcome.",
	});
export type OutcomeSchema = typeof OutcomeSchema;
export namespace OutcomeSchema {
	export type Type = z.infer<OutcomeSchema>;
}
