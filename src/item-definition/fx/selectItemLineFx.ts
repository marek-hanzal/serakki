import { Effect } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { selectLineFx } from "~/production-line/fx/selectLineFx";

/** Resolves the chosen Item capability's definition references before the shared selection. */
export const selectItemLineFx = Effect.fn("selectItemLineFx")(function* ({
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
	const lines: selectLineFx.Candidate[] = [];
	for (const { lineUid, weight } of item.item[type]?.lines ?? []) {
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
	return yield* selectLineFx({
		definitions: item.item,
		lines,
		origin,
		subjectItemId: item.id,
		runtime,
		randomSeed,
	});
});
