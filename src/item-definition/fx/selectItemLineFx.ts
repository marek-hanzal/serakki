import { prepareLineSelectionFx } from "~/production-line/fx/prepareLineSelectionFx";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";
import { Effect, Random } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { withLineSelectionUnlocksFx } from "~/production-line/fx/withLineSelectionUnlocksFx";
import { selectImmediateLineFx } from "~/production-line/fx/selectImmediateLineFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";

/** Resolves the chosen Item capability's definition references before the shared selection. */
export const selectItemLineFx = Effect.fnUntraced(function* ({
	item,
	type,
	origin,
	runtime,
	randomSeed,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly type: "interval" | "lifetime";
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
			type,
		},
	};
	const prepared = yield* prepareLineSelectionFx({
		pool,
		definitions: item.item,
		candidates: item.item[type]?.lines ?? [],
		readLineUidFn: ({ lineUid }) => lineUid,
		origin,
		runtime,
		subjectItemId: item.id,
		subject: item,
	});
	const candidates: selectImmediateLineFx.Candidate[] = [];
	for (const { lineUid, weight, available } of prepared.candidates) {
		const line = readItemLineFn({
			item: item.item,
			lineUid,
		});
		if (line === undefined)
			return yield* Effect.fail(
				new LineNotFoundError({
					itemId: item.id,
					lineUid,
				}),
			);
		candidates.push({
			line,
			weight,
			available,
			executionUid: readItemLineUseUidFn({
				type,
				uid: line.uid,
			}),
		});
	}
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
}, withLineSelectionUnlocksFx);
