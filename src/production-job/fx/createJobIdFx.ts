import { Effect } from "effect";

import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";

/** Creates one fresh stable identity for an active product-line job. */
export const createJobIdFx = Effect.fnUntraced(function* () {
	return yield* (yield* RuntimeIdAllocatorFx).issue;
});
