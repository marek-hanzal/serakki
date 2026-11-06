import { z } from "zod";
import { AtmosphereOutcomeSchema } from "./AtmosphereOutcomeSchema";
import { CounterOutcomeSchema } from "./CounterOutcomeSchema";
import { ItemOutcomeSchema } from "./ItemOutcomeSchema";
import { MoveOutcomeSchema } from "./MoveOutcomeSchema";
import { OrderOutcomeSchema } from "./OrderOutcomeSchema";
import { PlaylistOutcomeSchema } from "./PlaylistOutcomeSchema";
import { RemoveOutcomeSchema } from "./RemoveOutcomeSchema";
import { ReplaceOutcomeSchema } from "./ReplaceOutcomeSchema";
import { SpaceOutcomeSchema } from "./SpaceOutcomeSchema";
import { SpaceResetOutcomeSchema } from "./SpaceResetOutcomeSchema";
import { TimeOutcomeSchema } from "./TimeOutcomeSchema";

export const DirectOutcomeSchema = z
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
		RemoveOutcomeSchema,
		ReplaceOutcomeSchema,
	])
	.meta({
		id: "DirectOutcomeSchema",
		description: "An Outcome that can run without a selected Line.",
	});
export type DirectOutcomeSchema = typeof DirectOutcomeSchema;
export namespace DirectOutcomeSchema {
	export type Type = z.infer<DirectOutcomeSchema>;
}
