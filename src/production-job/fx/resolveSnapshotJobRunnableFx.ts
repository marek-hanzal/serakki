import { Effect, Option } from "effect";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";

import type { readJobRunnableSnapshotFn } from "~/production-job/fn/readJobRunnableSnapshotFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

const readSnapshotBoardItemLineFx = Effect.fnUntraced(function* ({
	job,
	snapshot,
}: {
	readonly job: JobSchema.Type;
	readonly snapshot: readJobRunnableSnapshotFn.Result;
}) {
	const item = snapshot.itemsById.get(job.ownerItemId);
	const owner =
		item === undefined ? undefined : Option.getOrUndefined(narrowBoardRuntimeItemFn(item));
	if (owner !== undefined) {
		const line = readItemLineUseFn({
			item: owner.item,
			executionUid: job.executionUid,
		});
		if (line?.type === "production")
			return {
				line,
				owner,
			} as const;
	}
	// The ordinary reader owns typed rejection and its owner → Board → line precedence.
	return yield* readBoardItemLineFx({
		ownerItemId: job.ownerItemId,
		executionUid: job.executionUid,
		runtime: snapshot.runtime,
	});
});

export const resolveSnapshotJobRunnableFx = Effect.fnUntraced(function* ({
	job,
	snapshot,
}: {
	readonly job: JobSchema.Type;
	readonly snapshot: readJobRunnableSnapshotFn.Result;
}) {
	const { owner, line } = yield* readSnapshotBoardItemLineFx({
		job,
		snapshot,
	});
	if (line.available === undefined) return true;
	const gate = yield* evaluateConditionGateFx({
		definitions: owner.item,
		conditionUid: line.available,
		explain: false,
		origin: owner.location,
		subject: owner,
		subjectItemId: owner.id,
		runtime: snapshot.runtime,
	});
	return gate.active;
});
