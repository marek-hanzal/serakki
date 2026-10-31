import { Effect } from "effect";

import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { abortJobRuntimeFx } from "~/production-job/fx/abortJobRuntimeFx";
import { attemptUnitsLineFx } from "~/production-action/fx/attemptUnitsLineFx";

export namespace cancelItemJobFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly jobId: IdSchema.Type;
	}
}

/** Cancels only the displayed job; completion or replacement before admission makes the click a no-op. Returns whether this exact job was cancelled in the committed transaction. */
export const cancelItemJobFx = Effect.fn("cancelItemJobFx")(function* ({
	ownerItemId,
	jobId,
}: cancelItemJobFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const job = runtime.jobs.find(
				(candidate) => candidate.id === jobId && candidate.ownerItemId === ownerItemId,
			);
			if (job === undefined)
				return [
					false,
					runtime,
				] as const;
			const aborted = yield* abortJobRuntimeFx({
				jobId,
				reason: "player-cancelled",
				runtime,
			});
			const reaction =
				job.depletedOwner === true
					? yield* attemptUnitsLineFx({
							itemId: ownerItemId,
							runtime: aborted.runtime,
							randomSeed: `serakki:production-cancel-units:v1:${job.id}`,
						})
					: {
							runtime: aborted.runtime,
							facts: [],
						};
			return [
				true,
				reaction.runtime,
				[
					...aborted.facts,
					...reaction.facts,
				],
			] as const;
		}),
	);
});
