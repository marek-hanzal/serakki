import { Effect } from "effect";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { assertBoardRuntimeItemFx } from "~/game-runtime/fx/assertBoardRuntimeItemFx";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";

/** Captured work depends on its recipe, not a still-assigned Production or timer source. */
export const readBoardJobLineFx = Effect.fn("readBoardJobLineFx")(function* ({
	job,
	runtime,
}: {
	readonly job: JobSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const owner = yield* assertBoardRuntimeItemFx(
		yield* readRuntimeItemByIdFx({
			itemId: job.ownerItemId,
			runtime,
		}),
	);
	const line = readItemLineFn({
		item: owner.item,
		lineUid: job.lineUid,
	});
	if (line === undefined)
		return yield* Effect.fail(
			new LineNotFoundError({
				itemId: owner.id,
				lineUid: job.lineUid,
			}),
		);
	return {
		owner,
		line,
	};
});
