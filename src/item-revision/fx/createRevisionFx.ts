import { Effect } from "effect";

import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";

/**
 * Creates one fresh opaque revision for one live runtime item.
 */
export const createRevisionFx = () =>
	Effect.flatMap(RuntimeIdentityFx, (identityFx) =>
		Effect.map(identityFx, (identity) => `revision:${identity}` satisfies RevisionSchema.Type),
	);
