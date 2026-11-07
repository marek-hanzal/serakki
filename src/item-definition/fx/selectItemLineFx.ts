import { prepareLineSelectionFx } from "~/production-line/fx/prepareLineSelectionFx";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";
import { Effect, Random } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { selectImmediateLineFx } from "~/production-line/fx/selectImmediateLineFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";

/** Selects a ready recipe directly from the Item timer's pool. */
export const selectItemLineFx = Effect.fnUntraced(function* ({
	item,
	intervalUid,
	origin,
	runtime,
	randomSeed,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly intervalUid: string;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly randomSeed: string;
}) {
	const pool: LineSelectionPool = {
		owner: {
			type: "item",
			itemId: item.id,
			itemUid: item.item.uid,
		},
		source: {
			type: "interval",
			uid: intervalUid,
		},
	};
	const timer = item.item.interval?.find(({ uid }) => uid === intervalUid);
	const prepared = yield* prepareLineSelectionFx({
		pool,
		definitions: item.item,
		candidates: timer === undefined ? [] : (readTimerLinesFn(timer) ?? []),
		readLineUidFn: ({ uid }) => uid,
		origin,
		runtime,
		subjectItemId: item.id,
		subject: item,
	});
	const candidates = prepared.candidates.map((candidate) => ({
		line: candidate,
		weight: candidate.weight,
		available: candidate.available,
		executionUid: readItemLineUseUidFn({
			type: "interval",
			uid: intervalUid,
			lineUid: candidate.uid,
		}),
	}));
	const selected = yield* selectImmediateLineFx({
		definitions: item.item,
		candidates,
		origin,
		subjectItemId: item.id,
		conditionSubject: item,
		runtime: prepared.runtime,
	}).pipe(Random.withSeed(randomSeed));
	return selected === undefined
		? {
				line: undefined,
				pool,
				runtime: prepared.runtime,
			}
		: {
				...selected,
				pool,
				runtime: prepared.runtime,
				unlockEvaluation: prepared.unlockEvaluation,
			};
});
