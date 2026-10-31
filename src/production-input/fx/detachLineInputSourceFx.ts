import { Effect } from "effect";

import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { assertOwnerIdleFx } from "~/line-execution/fx/assertOwnerIdleFx";
import { readRuntimeStackFn } from "~/game-runtime/fn/readRuntimeStackFn";

export namespace detachLineInputSourceFx {
	export interface Props {
		readonly runtime: RuntimeSchema.Type;
		readonly source: BoardRuntimeItemSchema.Type;
	}

	export type Result =
		| {
				readonly type: "active-job";
				readonly jobIds: readonly IdSchema.Type[];
		  }
		| {
				readonly type: "detached";
				readonly insertionIndex: number;
				readonly runtime: RuntimeSchema.Type;
		  };
}

/**
 * Detaches one idle material source while retaining its exact identity and passive state.
 *
 * Active or queued work refuses detachment. The source keeps its passive input subtree through
 * delivery and storage; only consume-mode job start discards it. Returning that subtree here
 * would also occupy the origin cell which the source's delivery must keep leased.
 * The source's own incoming deliveries turn home as it leaves the Board. Accepted
 * deliveries to sleeping forms retain those exact targets through the move.
 */
export const detachLineInputSourceFx = Effect.fn("detachLineInputSourceFx")(function* ({
	runtime,
	source,
}: detachLineInputSourceFx.Props) {
	const forms = readRuntimeStackFn({
		itemId: source.id,
		runtime,
	});
	const formIds = new Set(forms.map((form) => form.id));
	const jobIds = runtime.jobs.filter((job) => formIds.has(job.ownerItemId)).map((job) => job.id);
	if (jobIds.length > 0) {
		return {
			type: "active-job",
			jobIds,
		} satisfies detachLineInputSourceFx.Result;
	}
	const sourceIndex = runtime.items.findIndex((candidate) => candidate.id === source.id);

	for (const form of forms)
		yield* assertOwnerIdleFx({
			ownerItemId: form.id,
			runtime,
		});
	const detachedRuntime = {
		...runtime,
		items: runtime.items.filter((candidate) => candidate.id !== source.id),
	} satisfies RuntimeSchema.Type;
	const reconciledRuntime = yield* reconcileOutboundDeliveriesRuntimeFx({
		returnFromByOwnerItemId: new Map(
			forms.map((form) => [
				form.id,
				source.location,
			]),
		),
		runtime: detachedRuntime,
	});

	return {
		type: "detached",
		insertionIndex: sourceIndex,
		runtime: reconciledRuntime,
	} satisfies detachLineInputSourceFx.Result;
});
