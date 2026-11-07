import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace assertOwnerIdleFx {
	export interface Props {
		ownerItemId: IdSchema.Type;
		runtime: RuntimeSchema.Type;
	}
}

/** Rejects removal while one runtime item still owns an active Job. */
export const assertOwnerIdleFx = Effect.fnUntraced(function* ({
	ownerItemId,
	runtime,
}: assertOwnerIdleFx.Props) {
	const jobIds = runtime.jobs
		.filter((job) => job.ownerItemId === ownerItemId)
		.map((job) => job.id);

	if (jobIds.length === 0) {
		return;
	}

	return yield* Effect.fail(
		new JobOwnerBusyError({
			ownerItemId,
			jobIds,
		}),
	);
});
