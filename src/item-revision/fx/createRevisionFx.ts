import { Effect } from "effect";

import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";

/**
 * Issues a fresh revision from the session's shared identity cursor.
 */
export const createRevisionFx = () =>
	Effect.flatMap(RuntimeIdAllocatorFx, (allocator) => allocator.issue);
