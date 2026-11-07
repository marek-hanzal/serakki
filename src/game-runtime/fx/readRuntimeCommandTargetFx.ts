import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { assertRevisionFx } from "~/item-revision/fx/assertRevisionFx";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/**
 * Reads one command target and validates its captured revision.
 * The existing trace label stays stable because Effect diagnostics are observable.
 */
export const readRuntimeCommandTargetFx = Effect.fnUntraced(function* ({
	itemId,
	revision,
	runtime,
}: {
	readonly itemId: IdSchema.Type;
	readonly revision: RevisionSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const item = yield* readRuntimeItemByIdFx({
		itemId,
		runtime,
	});
	yield* assertRevisionFx({
		actualRevision: item.revision,
		entityId: item.id,
		expectedRevision: revision,
	});
	return item;
});
