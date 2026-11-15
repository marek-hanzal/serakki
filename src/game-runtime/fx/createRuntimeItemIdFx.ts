import { Effect } from "effect";

import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";

/**
 * Creates one stable identity for a newly spawned runtime item.
 */
export const createRuntimeItemIdFx = Effect.fnUntraced(function* () {
	return yield* (yield* RuntimeIdAllocatorFx).issue;
});
