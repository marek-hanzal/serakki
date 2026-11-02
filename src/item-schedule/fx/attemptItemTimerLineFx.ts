import { Effect } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import { selectItemLineFx } from "~/item-definition/fx/selectItemLineFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { attemptImmediateLineFx } from "~/production-line/fx/attemptImmediateLineFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** One pulse attempts once. Unavailable requirements or blocked settlement change nothing. */
export const attemptItemTimerLineFx = Effect.fnUntraced(function* ({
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
	const selected = yield* selectItemLineFx({
		item,
		type,
		origin,
		runtime,
		randomSeed,
	});
	if (selected === undefined)
		return {
			runtime,
			facts: [],
		} satisfies RuntimeFactResult;
	const { line, pool } = selected;
	const applied = yield* attemptImmediateLineFx({
		definitions: item.item,
		subjectItemId: item.id,
		subject: item,
		origin,
		runtime: selected.runtime,
		selectionPool: pool,
		candidates: [
			{
				line,
				weight: 1,
				executionUid: readItemLineUseUidFn({
					type,
					uid: line.uid,
				}),
			},
		],
		// Selection uses its own seeded draw; Outcomes retain their independent stream.
		randomSeed: JSON.stringify([
			"timer-outcome",
			randomSeed,
		]),
	});
	if (applied.type === "block" || applied.type === "unavailable")
		return {
			runtime,
			facts: [],
		} satisfies RuntimeFactResult;
	return {
		runtime: applied.runtime,
		facts: applied.facts,
	} satisfies RuntimeFactResult;
});
