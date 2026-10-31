import { Effect, Option } from "effect";
import type { JobSchema } from "~/line-execution/schema/JobSchema";
import { readBoardJobLineFx } from "~/line-execution/fx/readBoardJobLineFx";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";

import type { readJobRunnableSnapshotFn } from "~/line-execution/fn/readJobRunnableSnapshotFn";
import { resolveLiveJobRulesFx } from "~/line-execution/fx/resolveLiveJobRulesFx";

const readSnapshotBoardItemLineFx = Effect.fn("readSnapshotBoardItemLineFx")(function* ({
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
		const line = readItemLineFn({
			item: owner.item,
			lineUid: job.lineUid,
		});
		if (line !== undefined)
			return {
				line,
				owner,
			} as const;
	}
	// The ordinary reader owns typed rejection and its owner → Board → line precedence.
	return yield* readBoardJobLineFx({
		job,
		runtime: snapshot.runtime,
	});
});

export const resolveSnapshotJobRunnableFx = Effect.fn("resolveSnapshotJobRunnableFx")(function* ({
	job,
	snapshot,
}: {
	readonly job: JobSchema.Type;
	readonly snapshot: readJobRunnableSnapshotFn.Result;
}) {
	if (snapshot.itemsById.get(job.ownerItemId)?.location.scope === "stack") return false;
	if (snapshot.expiredMaterialJobIds.has(job.id)) return false;
	if (snapshot.terminalOwnerIds.has(job.ownerItemId)) return true;
	const { line, owner } = yield* readSnapshotBoardItemLineFx({
		job,
		snapshot,
	});
	const blockers = yield* resolveLiveJobRulesFx({
		line,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime: snapshot.runtime,
	});
	return blockers.length === 0;
});
