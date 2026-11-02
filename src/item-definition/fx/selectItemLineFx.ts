import { prepareLineSelectionFx } from "~/production-line/fx/prepareLineSelectionFx";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";
import { Effect } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { selectLineFx } from "~/production-line/fx/selectLineFx";
import { withLineSelectionUnlocksFx } from "~/production-line/fx/withLineSelectionUnlocksFx";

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
		references: item.item[type]?.lines ?? [],
		origin,
		runtime,
		subjectItemId: item.id,
		subject: item,
	});
	const lines: selectLineFx.Candidate[] = [];
	for (const { lineUid, weight } of prepared.references) {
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
		lines.push({
			line,
			weight,
		});
	}
	const line = yield* selectLineFx({
		definitions: item.item,
		lines,
		origin,
		subjectItemId: item.id,
		runtime: prepared.runtime,
		randomSeed,
	});
	return {
		line,
		pool,
		runtime: prepared.runtime,
	};
}, withLineSelectionUnlocksFx);
