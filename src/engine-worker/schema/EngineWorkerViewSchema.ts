import { z } from "zod";
import { isMatching, P } from "ts-pattern";
import { GameViewPublicationFields, GameViewSchema } from "~/game-view/schema/GameViewSchema";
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
const actorRow = z.tuple([
	actor.id,
	actor.itemUid,
	actor.position.shape.x,
	actor.position.shape.y,
	actor.materialUid,
	actor.running,
	actor.shortcutAvailable,
	actor.progressRatio,
]);
const bindActorFn = ([
	id,
	itemUid,
	x,
	y,
	materialUid,
	running,
	shortcutAvailable,
	progressRatio,
]: z.infer<typeof actorRow>): GameViewSchema.Actor => {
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
};
const detail = GameViewSchema.shape.detail.unwrap();
const line = detail.shape.actionLine.unwrap().extend({
	blockingHint: witness.optional(),
});

export const EngineWorkerViewSchema = GameViewSchema.extend({
	board: board
		.extend({
			actors: z.array(actorRow.transform(bindActorFn)),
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

// The SKB2 reader owns the bytes. C++ writes the actor tuples and Detail values;
// the Worker only binds actor fields and authored Condition hints.
export const EngineWorkerPublishedViewSchema = EngineWorkerViewSchema.extend({
	...GameViewPublicationFields,
	board: board
		.extend({
			actors: z
				.custom<z.infer<typeof actorRow>[]>(Array.isArray)
				.transform((rows) => rows.map(bindActorFn)),
		})
		.nullable(),
	detail: z
		.custom<NonNullable<EngineWorkerViewSchema.Type["detail"]>>(
			isMatching({
				lines: P.array(),
			}),
		)
		.nullable(),
});
