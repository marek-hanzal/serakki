import { z } from "zod";
import { isMatching, P } from "ts-pattern";
import { readNativeDropKindFn } from "~/engine-worker/fn/readNativeDropKindFn";
import { GameViewPublicationFields, GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";

/** C++ decides the witness; immutable authored hint text is bound by the exact JS catalog. */
const witness = z.strictObject({
	conditionUid: IdSchema,
	ruleSetUid: IdSchema.optional(),
	ruleIndex: NonNegativeIntegerSchema,
	hasHint: z.boolean(),
});
const board = GameViewSchema.shape.board.unwrap();
const actor = board.shape.actors.element.shape;
// Both Board replies use this row. The decoder uses duration 0 when there is no progress.
const actorRow = z.tuple([
	actor.id,
	actor.itemUid,
	actor.position.shape.x,
	actor.position.shape.y,
	actor.materialUid,
	actor.running,
	actor.shortcutAvailable,
	TimeSchema,
	TimeSchema,
]);
const bindActorFn = ([
	id,
	itemUid,
	x,
	y,
	materialUid,
	running,
	shortcutAvailable,
	remainingMs,
	durationMs,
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
	if (durationMs > 0) result.jobProgress = { remainingMs, durationMs };
	return result;
};
const detail = GameViewSchema.shape.detail.unwrap();
const line = detail.shape.actionLine.unwrap().extend({
	blockingHint: witness.optional(),
});

const isActiveInteractionFn = isMatching({
	state: "active",
	preview: P.optional(P.unknown),
});
const bindNativeInteractionFn = (value: unknown) => {
	if (!isActiveInteractionFn(value) || value.preview === null) return value;
	const kind = readNativeDropKindFn(value.preview);
	return kind === undefined
		? undefined
		: {
				...value,
				preview: {
					kind,
				},
			};
};

export const EngineWorkerViewSchema = GameViewSchema.extend({
	interaction: z.preprocess(bindNativeInteractionFn, GameViewSchema.shape.interaction),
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

// Binding the preview keeps the borrowed candidate list intact regardless of its size.
export const EngineWorkerPublishedViewSchema = EngineWorkerViewSchema.extend({
	...GameViewPublicationFields,
	interaction: z.preprocess(bindNativeInteractionFn, GameViewPublicationFields.interaction),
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
