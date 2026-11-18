import { z } from "zod";
import { AtmosphereOutcomeSchema } from "./AtmosphereOutcomeSchema";
import { CounterOutcomeSchema } from "./CounterOutcomeSchema";
import { CounterTransferOutcomeSchema } from "./CounterTransferOutcomeSchema";
import { ItemOutcomeSchema } from "./ItemOutcomeSchema";
import { MoveOutcomeSchema } from "./MoveOutcomeSchema";
import { OrderOutcomeSchema } from "./OrderOutcomeSchema";
import { PlaylistOutcomeSchema } from "./PlaylistOutcomeSchema";
import { RemoveOutcomeSchema } from "./RemoveOutcomeSchema";
import { ReplaceOutcomeSchema } from "./ReplaceOutcomeSchema";
import { SpaceOutcomeSchema } from "./SpaceOutcomeSchema";
import { SpaceResetOutcomeSchema } from "./SpaceResetOutcomeSchema";
import { TimeOutcomeSchema } from "./TimeOutcomeSchema";

export const OutcomeSchema = z
	.union([
		CounterOutcomeSchema,
		CounterTransferOutcomeSchema,
		OrderOutcomeSchema,
		ItemOutcomeSchema,
		MoveOutcomeSchema,
		SpaceOutcomeSchema,
		SpaceResetOutcomeSchema,
		PlaylistOutcomeSchema,
		AtmosphereOutcomeSchema,
		TimeOutcomeSchema,
		RemoveOutcomeSchema,
		ReplaceOutcomeSchema,
	])
	.meta({
		id: "OutcomeSchema",
		description:
			"One authored item, counter, order, move, remove, replace, space, space-reset, time, atmosphere or playlist outcome.",
	});
export type OutcomeSchema = typeof OutcomeSchema;
export namespace OutcomeSchema {
	export type Type = z.infer<OutcomeSchema>;
}
