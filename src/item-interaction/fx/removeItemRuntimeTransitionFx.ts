import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { Effect } from "effect";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { assertOwnerIdleFx } from "~/production-job/fx/assertOwnerIdleFx";
import type { RemoveItemCommand } from "~/item-interaction/type/RemoveItemCommand";
import { readBoardItemReferenceFx } from "~/item-interaction/fx/readBoardItemReferenceFx";
import { BoardItemReferenceConflictError } from "~/item-interaction/error/BoardItemReferenceConflictError";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { removeRuntimeItemFx } from "~/game-runtime/fx/removeRuntimeItemFx";
import { readRuntimeCommandTargetFx } from "~/game-runtime/fx/readRuntimeCommandTargetFx";

export namespace removeItemRuntimeTransitionFx {
	export type Props = RemoveItemCommand & {
		readonly runtime: RuntimeSchema.Type;
	};

	export interface Result {
		readonly events: readonly EngineFact[];
		readonly item: RuntimeItemSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Computes the canonical validated item-removal transition inside one caller-owned mutation. */
export const removeItemRuntimeTransitionFx = Effect.fn("removeItemRuntimeTransitionFx")(function* (
	props: removeItemRuntimeTransitionFx.Props,
) {
	const { runtime } = props;
	const item =
		props.kind === "semantic"
			? yield* readBoardItemReferenceFx({
					reference: props.item,
					runtime,
				})
			: yield* readRuntimeCommandTargetFx({
					...props.item,
					runtime,
				});
	if (props.kind === "semantic" && props.item.location.space !== runtime.currentSpace)
		return yield* Effect.fail(
			new BoardItemReferenceConflictError({
				itemId: props.item.itemId,
			}),
		);
	yield* assertOwnerIdleFx({
		ownerItemId: item.id,
		runtime,
	});

	const disappearedEvent = {
		type: GameEventEnumSchema.enum.ItemDisappeared,
		space: (yield* readItemPhysicalContextFx({
			item,
			runtime,
		})).origin.space,
		itemId: item.id,
		itemUid: item.item.uid,
		location: item.location,
	} satisfies GameEventSchema.Type;
	const removal = yield* removeRuntimeItemFx({
		item,
		runtime,
	});

	return {
		events: [
			disappearedEvent,
			...removal.events,
		],
		item,
		runtime: removal.runtime,
	} satisfies removeItemRuntimeTransitionFx.Result;
});
