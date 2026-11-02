import { Effect, Option } from "effect";

import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

interface ReadRuntimeItemByIdProps {
	itemId: IdSchema.Type;
	runtime: RuntimeSchema.Type;
}

/**
 * Reads one item from an explicit immutable runtime snapshot.
 */
export const readRuntimeItemByIdFx = Effect.fnUntraced(function* ({
	itemId,
	runtime,
}: ReadRuntimeItemByIdProps) {
	const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const item =
		index === undefined
			? runtime.items.find((item) => item.id === itemId)
			: runtime.items[index.findSlotFn(runtime.items, itemId)];
	if (item === undefined) {
		return yield* Effect.fail(
			new ItemNotFoundError({
				itemId,
			}),
		);
	}

	return item satisfies RuntimeItemSchema.Type;
});
