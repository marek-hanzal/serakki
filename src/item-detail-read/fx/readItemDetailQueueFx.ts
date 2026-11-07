import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { Effect, Option, Result } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import type { JobStatusEnumSchema } from "~/production-job/schema/JobStatusEnumSchema";
import { narrowLineOwnerItemFn } from "~/production-job/fn/narrowLineOwnerItemFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { assertLineEnqueueConditionsFx } from "~/production-job/fx/assertLineEnqueueConditionsFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

interface ItemDetailQueueRequest {
	readonly requestId: IdSchema.Type;
	readonly executionUid: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly status: "inputs-ready" | "waiting-inputs" | "blocked-active" | "blocked-condition";
}

interface ItemDetailQueueActiveJob {
	readonly jobId: IdSchema.Type;
	readonly executionUid: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly status: JobStatusEnumSchema.Type;
}

export namespace readItemDetailQueueFx {
	export interface Props {
		readonly itemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export type Result =
		| {
				readonly kind: "available";
				readonly active: readonly ItemDetailQueueActiveJob[];
				readonly request: readonly ItemDetailQueueRequest[];
		  }
		| {
				readonly kind: "unavailable";
		  };
}

const unavailable = {
	kind: "unavailable",
} as const satisfies readItemDetailQueueFx.Result;

const readVisibleWorkLineUidsFx = Effect.fnUntraced(function* ({
	lineOwner,
	owner,
	runtime,
	workLineUids,
}: {
	readonly lineOwner: ItemSchema.Type;
	readonly owner: RuntimeSchema.Type["items"][number];
	readonly runtime: RuntimeSchema.Type;
	readonly workLineUids: ReadonlySet<IdSchema.Type>;
}) {
	const visibleLineUids = new Set<IdSchema.Type>();
	for (const line of readItemLineUsesFn({
		item: lineOwner,
	})) {
		if (!workLineUids.has(line.uid)) continue;
		const visible =
			line.type !== "production" ||
			(yield* evaluateConditionGateFx({
				explain: false,
				definitions: owner.item,
				conditionUid: line.visible,
				origin: owner.location,
				subjectItemId: owner.id,
				runtime,
			})).active;
		if (visible) visibleLineUids.add(line.uid);
	}
	return visibleLineUids;
});

/** Projects active and queued line work for one exact line owner. */
export const readItemDetailQueueFx = Effect.fnUntraced(function* ({
	itemId,
	runtime,
}: readItemDetailQueueFx.Props) {
	const owner = runtime.items.find((candidate) => candidate.id === itemId);
	if (owner === undefined) return unavailable;
	const allActive = runtime.jobs.filter((job) => job.ownerItemId === owner.id);
	const lineOwner = narrowLineOwnerItemFn(owner.item);
	if (Option.isNone(lineOwner) && allActive.length === 0) return unavailable;
	const boundLines = readItemLineUsesFn({
		item: owner.item,
	}).filter((line) => line.type === "production");
	const allRequests = runtime.jobQueue.filter((request) => request.ownerItemId === owner.id);
	const visibleWorkLineUids = yield* readVisibleWorkLineUidsFx({
		lineOwner: owner.item,
		owner,
		runtime,
		workLineUids: new Set([
			...allActive.map((job) => job.executionUid),
			...allRequests.map((request) => request.executionUid),
		]),
	});
	const active = yield* Effect.forEach(
		allActive.filter((job) => visibleWorkLineUids.has(job.executionUid)),
		(job) =>
			Effect.gen(function* () {
				const line = boundLines.find((line) => line.uid === job.executionUid);
				if (line === undefined)
					return yield* Effect.die(new Error(`Job ${job.id} Production is missing.`));
				return {
					jobId: job.id,
					executionUid: job.executionUid,
					lineUid: line.lineUid,
					status: yield* resolveActiveJobStatusFx({
						job,
						runtime,
					}),
				};
			}),
	);
	const requests = allRequests.flatMap((request) => {
		const line = boundLines.find((line) => line.uid === request.executionUid);
		return line === undefined || !visibleWorkLineUids.has(request.executionUid)
			? []
			: [
					{
						request,
						lineUid: line.lineUid,
					},
				];
	});
	const projectedRequests = yield* Effect.forEach(requests, ({ request, lineUid }) =>
		Effect.gen(function* () {
			const status = yield* Effect.gen(function* () {
				if (allActive.length > 0) return "blocked-active" as const;
				const start = yield* resolveLineStartFx({
					ownerItemId: owner.id,
					executionUid: request.executionUid,
					runtime,
				});
				if (!start.run.available) return "blocked-condition" as const;
				const hardConditions = yield* Effect.result(
					assertLineEnqueueConditionsFx(start.run),
				);
				if (Result.isFailure(hardConditions)) return "blocked-condition" as const;
				// Readiness does not predict competition or dispatch order.
				return start.run.ready ? ("inputs-ready" as const) : ("waiting-inputs" as const);
			});
			return {
				requestId: request.id,
				executionUid: request.executionUid,
				lineUid,
				status,
			} satisfies ItemDetailQueueRequest;
		}),
	);
	return {
		kind: "available",
		active,
		request: projectedRequests,
	} satisfies readItemDetailQueueFx.Result;
});
