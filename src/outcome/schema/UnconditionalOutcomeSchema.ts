import { LockOutcomeSchema } from "./LockOutcomeSchema";
import { SpaceResetOutcomeSchema } from "./SpaceResetOutcomeSchema";
import { OrderOutcomeSchema } from "./OrderOutcomeSchema";
import { AtmosphereOutcomeSchema } from "./AtmosphereOutcomeSchema";
import { z } from "zod";
import { ItemOutcomeSchema } from "./ItemOutcomeSchema";
import { SpaceOutcomeSchema } from "./SpaceOutcomeSchema";
import { MoveOutcomeSchema } from "./MoveOutcomeSchema";
import { PlaylistOutcomeSchema } from "./PlaylistOutcomeSchema";
import { TimeOutcomeSchema } from "./TimeOutcomeSchema";
import { RemoveOutcomeSchema } from "./RemoveOutcomeSchema";
import { CounterOutcomeSchema } from "./CounterOutcomeSchema";
import { ReplaceOutcomeSchema } from "./ReplaceOutcomeSchema";
export const UnconditionalOutcomeSchema = z
	.union([
		CounterOutcomeSchema,
		OrderOutcomeSchema,
		ItemOutcomeSchema,
		MoveOutcomeSchema,
		LockOutcomeSchema,
		SpaceOutcomeSchema,
		SpaceResetOutcomeSchema,
		PlaylistOutcomeSchema,
		AtmosphereOutcomeSchema,
		TimeOutcomeSchema,
		RemoveOutcomeSchema,
		ReplaceOutcomeSchema,
	])
	.meta({
		id: "UnconditionalOutcomeSchema",
		description:
			"One authored item, counter, order, move, lock, remove, replace, space, space-reset, time, atmosphere or playlist outcome.",
	});
export type UnconditionalOutcomeSchema = typeof UnconditionalOutcomeSchema;
export namespace UnconditionalOutcomeSchema {
	export type Type = z.infer<UnconditionalOutcomeSchema>;
}
