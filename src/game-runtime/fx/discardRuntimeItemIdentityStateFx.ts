import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { JobOwnerBusyError } from "~/line-execution/error/JobOwnerBusyError";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

interface DiscardRuntimeItemIdentityStateProps {
	readonly ownerItemIds: ReadonlySet<IdSchema.Type>;
	readonly runtime: RuntimeSchema.Type;
}

/** Discards default-line intent only after proving that no pending work owns the identities. */
export const discardRuntimeItemIdentityStateFx = Effect.fn("discardRuntimeItemIdentityStateFx")(
	function* ({ ownerItemIds, runtime }: DiscardRuntimeItemIdentityStateProps) {
		const queuedRequests = runtime.jobQueue.filter((request) =>
			ownerItemIds.has(request.ownerItemId),
		);
		const queuedOwnerItemId = queuedRequests[0]?.ownerItemId;
		if (queuedOwnerItemId !== undefined) {
			return yield* Effect.fail(
				new JobOwnerBusyError({
					ownerItemId: queuedOwnerItemId,
					jobIds: [],
					requestIds: queuedRequests.map((request) => request.id),
				}),
			);
		}

		const defaultProductionByOwnerItemId = {
			...runtime.defaultProductionByOwnerItemId,
		};
		for (const ownerItemId of ownerItemIds) {
			delete defaultProductionByOwnerItemId[ownerItemId];
		}
		return {
			...runtime,
			defaultProductionByOwnerItemId,
		} satisfies RuntimeSchema.Type;
	},
);
