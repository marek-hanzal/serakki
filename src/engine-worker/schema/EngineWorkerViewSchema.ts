import { z } from "zod";
import { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** C++ decides the witness; immutable authored hint text is bound by the exact JS catalog. */
const witness = z.strictObject({
	conditionUid: IdSchema,
	ruleSetUid: IdSchema.optional(),
	ruleIndex: NonNegativeIntegerSchema,
	hasHint: z.boolean(),
});
const detail = GameViewSchema.shape.detail.unwrap();
const line = detail.shape.actionLine.unwrap().extend({
	blockingHint: witness.optional(),
});

export const EngineWorkerViewSchema = GameViewSchema.extend({
	detail: detail
		.extend({
			actionLine: line.nullable(),
			lines: z.array(line),
		})
		.nullable(),
});
export type EngineWorkerViewSchema = typeof EngineWorkerViewSchema;
export namespace EngineWorkerViewSchema {
	export type Type = z.infer<EngineWorkerViewSchema>;
	export type Witness = z.infer<typeof witness>;
}
