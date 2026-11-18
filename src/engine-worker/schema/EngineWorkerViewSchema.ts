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
const board = GameViewSchema.shape.board.unwrap();
const actor = board.shape.actors.element.shape;
// GameView::append_board writes the same row for publications and explicit Board reads.
const actorRow = z
	.tuple([
		actor.id,
		actor.itemUid,
		actor.position.shape.x,
		actor.position.shape.y,
		actor.materialUid,
		actor.running,
		actor.shortcutAvailable,
		actor.progressRatio,
	])
	.transform(([id, itemUid, x, y, materialUid, running, shortcutAvailable, progressRatio]) => {
		const result: GameViewSchema.Actor = {
			id,
			itemUid,
			position: {
				x,
				y,
			},
			materialUid,
			running,
			shortcutAvailable,
		};
		if (progressRatio !== undefined) result.progressRatio = progressRatio;
		return result;
	});
const detail = GameViewSchema.shape.detail.unwrap();
const line = detail.shape.actionLine.unwrap().extend({
	blockingHint: witness.optional(),
});

export const EngineWorkerViewSchema = GameViewSchema.extend({
	board: board
		.extend({
			actors: z.array(actorRow),
		})
		.nullable(),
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
