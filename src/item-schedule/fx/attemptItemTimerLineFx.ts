import { Effect } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { attemptImmediateLineFx } from "~/production-line/fx/attemptImmediateLineFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** One pulse attempts once. Unavailable requirements or blocked settlement change nothing. */
export const attemptItemTimerLineFx = Effect.fn("attemptItemTimerLineFx")(function* ({
	item,
	line,
	type,
	origin,
	runtime,
	randomSeed,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly type: "interval" | "lifetime";
	readonly origin: BoardLocationSchema.Type;
	readonly line: LineSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly randomSeed: string;
}) {
	const applied = yield* attemptImmediateLineFx({
		definitions: item.item,
		subjectItemId: item.id,
		origin,
		runtime,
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
	return {
		runtime: applied.runtime,
		facts: applied.facts,
	} satisfies RuntimeFactResult;
});
