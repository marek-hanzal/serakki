import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { resolveBoardItemLineFx } from "~/production-job/fx/resolveBoardItemLineFx";

export namespace readBoardItemLineFx {
	export interface Props {
		readonly productionUid: IdSchema.Type;
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Reads one board line together with its exact live owner. */
export const readBoardItemLineFx = Effect.fnUntraced(function* ({
	productionUid,
	ownerItemId,
	runtime,
}: readBoardItemLineFx.Props) {
	const item = yield* readRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
	});
	return yield* resolveBoardItemLineFx({
		item,
		productionUid,
	});
});
