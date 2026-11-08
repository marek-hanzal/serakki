import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";

export namespace abortJobRuntimeFx {
	export interface Props {
		readonly jobId: IdSchema.Type;
		readonly reason: "player-cancelled" | "owner-removed";
		readonly runtime: RuntimeSchema.Type;
	}
	export interface Result {
		readonly facts: readonly EngineFact[];
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Paid work owns no input identities; abort removes only that work, without refunds. */
export const abortJobRuntimeFx = Effect.fnUntraced(function* ({
	jobId,
	reason,
	runtime,
}: abortJobRuntimeFx.Props) {
	const job = runtime.jobs.find((entry) => entry.id === jobId);
	if (job === undefined) return yield* Effect.die(new Error(`Job ${jobId} is missing.`));
	const owner = yield* readRuntimeItemByIdFx({
		itemId: job.ownerItemId,
		runtime,
	});
	if (reason === "player-cancelled") yield* assertItemAvailableFx(owner);
	return {
		runtime: {
			...runtime,
			jobs: runtime.jobs.filter((entry) => entry.id !== jobId),
		},
		facts: [
			{
				type: "job:aborted",
				space: owner.location.space,
				jobId,
				ownerItemId: owner.id,
				itemUid: owner.item.uid,
				productionUid: job.productionUid,
				reason,
			},
		],
	} satisfies abortJobRuntimeFx.Result;
});
