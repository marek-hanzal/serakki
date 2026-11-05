import { z } from "zod";
import { OutcomeConditionsSchema } from "./OutcomeConditionsSchema";
import { CounterOutcomeSchema } from "./CounterOutcomeSchema";
import { OrderOutcomeSchema } from "./OrderOutcomeSchema";
import { ItemOutcomeSchema } from "./ItemOutcomeSchema";
import { MoveOutcomeSchema } from "./MoveOutcomeSchema";
import { LockOutcomeSchema } from "./LockOutcomeSchema";
import { SpaceOutcomeSchema } from "./SpaceOutcomeSchema";
import { SpaceResetOutcomeSchema } from "./SpaceResetOutcomeSchema";
import { PlaylistOutcomeSchema } from "./PlaylistOutcomeSchema";
import { AtmosphereOutcomeSchema } from "./AtmosphereOutcomeSchema";
import { TimeOutcomeSchema } from "./TimeOutcomeSchema";
import { RemoveOutcomeSchema } from "./RemoveOutcomeSchema";
import { ReplaceOutcomeSchema } from "./ReplaceOutcomeSchema";

/** The gated variants derive their operation fields from the exact unconditional schemas. */
export const ConditionalOutcomeSchema = z
	.union([
		CounterOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		OrderOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		...ItemOutcomeSchema.options.map((schema) => schema.extend(OutcomeConditionsSchema.shape)),
		MoveOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		LockOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		SpaceOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		SpaceResetOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		PlaylistOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		AtmosphereOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		TimeOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		RemoveOutcomeSchema.extend(OutcomeConditionsSchema.shape),
		ReplaceOutcomeSchema.extend(OutcomeConditionsSchema.shape),
	])
	.meta({
		id: "ConditionalOutcomeSchema",
		description:
			"One condition-gated operation with both required Enable and Disable references.",
	});
export type ConditionalOutcomeSchema = typeof ConditionalOutcomeSchema;
export namespace ConditionalOutcomeSchema {
	export type Type = z.infer<ConditionalOutcomeSchema>;
}
