import { Effect } from "effect";

import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { readRuntimeItemOwnedStateFn } from "~/game-runtime/fn/readRuntimeItemOwnedStateFn";
import { discardRuntimeItemOwnedStateFx } from "~/game-runtime/fx/discardRuntimeItemOwnedStateFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

type DiscardEvent = Extract<
	GameEventSchema.Type,
	{
		type: "item:discarded";
	}
>;

export namespace discardRuntimeItemTreeFx {
	export interface Props {
		readonly item: RuntimeItemSchema.Type;
		readonly ownerItemId: IdSchema.Type;
		readonly space: string;
		readonly runtime: RuntimeSchema.Type;
		readonly ownershipRuntime?: RuntimeSchema.Type;
	}

	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly events: readonly GameEventSchema.Type[];
	}
}

/** Discards aborted consumed inputs and their passive children, auditing each exact identity. */
export const discardRuntimeItemTreeFx = Effect.fn("discardRuntimeItemTreeFx")(function* ({
	item,
	ownerItemId,
	space,
	runtime,
	ownershipRuntime = runtime,
}: discardRuntimeItemTreeFx.Props) {
	const owned = readRuntimeItemOwnedStateFn({
		ownerItemId: item.id,
		runtime,
	});
	const detached = yield* discardRuntimeItemOwnedStateFx({
		ownershipRuntime,
		ownerItemId: item.id,
		runtime,
	});
	const removed = yield* removeRuntimeItemIdentityFx({
		ownershipRuntime,
		item,
		runtime: detached.runtime,
	});
	return {
		runtime: removed.runtime,
		events: [
			...detached.events,
			...removed.events,
			...[
				item,
				...owned.inputItems,
			].map(
				(lost): DiscardEvent => ({
					type: "item:discarded",
					space,
					ownerItemId,
					itemId: lost.id,
					itemUid: lost.item.uid,
					quantity: 1,
					source: "consumed-input",
					reason: "job-aborted",
				}),
			),
		],
	} satisfies discardRuntimeItemTreeFx.Result;
});
