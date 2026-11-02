import { Effect } from "effect";

import { createRevisionFx } from "~/item-revision/fx/createRevisionFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

interface ReviseRuntimeItemProps<Item extends RuntimeItemSchema.Type> {
	item: Item;
}

/**
 * Assigns a fresh revision to one already mutated runtime item value.
 */
export const reviseRuntimeItemFx = <Item extends RuntimeItemSchema.Type>(
	props: ReviseRuntimeItemProps<Item>,
) =>
	Effect.suspend(() => {
		const { item } = props;
		return Effect.map(createRevisionFx(), (revision) => ({
			...item,
			revision,
		}));
	});
