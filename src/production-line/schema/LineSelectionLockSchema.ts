import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** A pool remembers only its selected definition and the owner's unlock Condition. */
export const LineSelectionLockSchema = z
	.strictObject({
		lineUid: IdSchema,
		unlockConditionUid: IdSchema.optional(),
	})
	.meta({
		id: "LineSelectionLockSchema",
	});
export type LineSelectionLockSchema = typeof LineSelectionLockSchema;
export namespace LineSelectionLockSchema {
	export type Type = z.infer<LineSelectionLockSchema>;
}
