import { Effect } from "effect";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** Exact fixture transfer under the canonical lock; gameplay contact and navigation never run. */
export const relocateStudioBoardItemFx = Effect.fn("relocateStudioBoardItemFx")(function* ({
	itemId,
	location,
}: {
	readonly itemId: RuntimeIdSchema.Type;
	readonly location: BoardLocationSchema.Type;
}) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const item = yield* readRuntimeItemByIdFx({
				itemId,
				runtime,
			});
			const moved = yield* relocateBoardItemFx({
				itemId,
				runtime,
				origin: location,
				originItemId: itemId,
				exact: true,
			});
			return [
				{
					itemId,
					itemUid: item.item.uid,
					previousLocation: item.location,
					location,
				},
				moved.runtime,
				moved.events,
			] as const;
		}),
	);
});
