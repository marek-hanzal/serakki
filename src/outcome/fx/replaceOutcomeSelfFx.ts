import { Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { createRuntimeItemIdFx } from "~/game-runtime/fx/createRuntimeItemIdFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";

/** Retires exact Board Self and initializes an independent identity at its released cell. */
export const replaceOutcomeSelfFx = Effect.fnUntraced(function* ({
	ownerItemId,
	itemUid,
	runtime,
}: {
	readonly ownerItemId: string;
	readonly itemUid: string;
	readonly runtime: RuntimeSchema.Type;
}) {
	const owner = runtime.items.find(({ id }) => id === ownerItemId);
	if (owner === undefined)
		return {
			runtime,
			facts: [],
		};
	const replacement = yield* createRuntimeItemFx({
		id: yield* createRuntimeItemIdFx(),
		item: yield* resolveItemFx({
			itemUid,
		}),
		location: owner.location,
	});
	const removed = yield* forceRemoveRuntimeItemFx({
		item: owner,
		origin: owner.location,
		runtime,
		replacement,
	});
	return {
		runtime: removed.runtime,
		facts: [
			...removed.facts,
			{
				type: "lifecycle:settled",
				cause: "removed",
				itemId: owner.id,
				itemUid: owner.item.uid,
				location: owner.location,
				visible: true,
				replacementItemIds: [
					replacement.id,
				],
			} satisfies EngineFact,
		],
	};
});
