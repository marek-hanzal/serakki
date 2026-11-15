import { Effect } from "effect";

import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { RevisionConflictError } from "~/item-revision/error/RevisionConflictError";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";

export namespace assertRevisionFx {
	export interface Props {
		actualRevision: RevisionSchema.Type;
		entityId: RuntimeIdSchema.Type;
		expectedRevision: RevisionSchema.Type;
	}
}

/**
 * Rejects one stale optimistic-concurrency token.
 */
export const assertRevisionFx = Effect.fnUntraced(function* ({
	actualRevision,
	entityId,
	expectedRevision,
}: assertRevisionFx.Props) {
	if (actualRevision !== expectedRevision) {
		return yield* Effect.fail(
			new RevisionConflictError({
				entityId,
			}),
		);
	}
});
