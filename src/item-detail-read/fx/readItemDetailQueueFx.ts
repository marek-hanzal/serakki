import { Effect, Option, Result } from "effect";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import type { JobStatusEnumSchema } from "~/production-job/schema/JobStatusEnumSchema";
import type { JobQueueRequestSchema } from "~/production-job/schema/JobQueueRequestSchema";
import { narrowLineOwnerItemFn } from "~/production-line/fn/narrowLineOwnerItemFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { assertLineEnqueueConditionsFx } from "~/production-job/fx/assertLineEnqueueConditionsFx";
import { lineRulesFx } from "~/production-line/fx/lineRulesFx";
import { resolveLineShowFn } from "~/production-line/fn/resolveLineShowFn";
import { RuleTypeSchema } from "~/production-line/schema/RuleTypeSchema";

interface ItemDetailQueueRequest {
	readonly requestId: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly status: "inputs-ready" | "waiting-inputs" | "blocked-active" | "blocked-condition";
}

interface ItemDetailQueueActiveJob {
	readonly jobId: IdSchema.Type;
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

const readVisibleWorkLineUidsFx = Effect.fn("readVisibleWorkLineUidsFx")(function* ({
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
	for (const line of lineOwner.lines) {
		if (!workLineUids.has(line.uid)) continue;
		if (owner.location.scope !== LocationScopeEnumSchema.enum.Board) {
			if (line.show) visibleLineUids.add(line.uid);
			continue;
		}
		const visibilityRules = line.rules.filter(
			(rule) =>
				rule.type === RuleTypeSchema.enum.Show || rule.type === RuleTypeSchema.enum.Hide,
		);
		const rules = yield* lineRulesFx({
			origin: owner.location,
			subjectItemId: owner.id,
			rules: visibilityRules,
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		);
		if (
			resolveLineShowFn({
				line,
				rules,
			})
		)
			visibleLineUids.add(line.uid);
	}
	return visibleLineUids;
});

/** Admitted queue intent still waits for its selected material and physical delivery settlement. */
const readQueuedLineSupplyStatusFx = Effect.fn("readQueuedLineSupplyStatusFx")(function* ({
	request,
	requests,
	start,
	runtime,
}: {
	readonly request: JobQueueRequestSchema.Type;
	readonly requests: readonly JobQueueRequestSchema.Type[];
	readonly start: resolveLineStartFx.Result;
	readonly runtime: RuntimeSchema.Type;
}) {
	const selected = requests.find(
		(candidate) => candidate.lineUid === request.lineUid && candidate.materialSelected,
	);
	if (selected !== undefined)
		return selected.id === request.id &&
			start.run.ready &&
			!start.hasPendingDeliveries &&
			!start.hasExpiredInput
			? ("inputs-ready" as const)
			: ("waiting-inputs" as const);
	const coverage = yield* readLineInputAutofillCoverageFx({
		ownerItemId: start.ownerItemId,
		lineUid: request.lineUid,
		runtime,
	});
	if (coverage.type === "incomplete" || coverage.plan.entry.length > 0)
		return "waiting-inputs" as const;
	// Each row reads the same snapshot; readiness does not predict dispatch order.
	return start.run.ready ? ("inputs-ready" as const) : ("blocked-condition" as const);
});

/** Projects active and queued line work for one exact line owner. */
export const readItemDetailQueueFx = Effect.fn("readItemDetailQueueFx")(function* ({
	itemId,
	runtime,
}: readItemDetailQueueFx.Props) {
	const owner = runtime.items.find((candidate) => candidate.id === itemId);
	if (owner === undefined) return unavailable;
	const lineOwner = narrowLineOwnerItemFn(owner.item);
	if (Option.isNone(lineOwner)) return unavailable;
	const allActive = runtime.jobs.filter((job) => job.ownerItemId === owner.id);
	const allRequests = runtime.jobQueue.filter((request) => request.ownerItemId === owner.id);
	const visibleWorkLineUids = yield* readVisibleWorkLineUidsFx({
		lineOwner: lineOwner.value,
		owner,
		runtime,
		workLineUids: new Set([
			...allActive.map((job) => job.lineUid),
			...allRequests.map((request) => request.lineUid),
		]),
	});
	const active = yield* Effect.forEach(
		allActive.filter((job) => visibleWorkLineUids.has(job.lineUid)),
		(job) =>
			resolveActiveJobStatusFx({
				job,
				runtime,
			}).pipe(
				Effect.map((status) => ({
					jobId: job.id,
					lineUid: job.lineUid,
					status,
				})),
			),
	);
	const requests = allRequests.filter((request) => visibleWorkLineUids.has(request.lineUid));
	const projectedRequests = yield* Effect.forEach(requests, (request) =>
		Effect.gen(function* () {
			const status = yield* Effect.gen(function* () {
				if (allActive.length > 0) return "blocked-active" as const;
				if (owner.location.scope !== LocationScopeEnumSchema.enum.Board)
					return "blocked-condition" as const;
				const start = yield* resolveLineStartFx({
					ownerItemId: owner.id,
					lineUid: request.lineUid,
					runtime,
				});
				const nonMaterialInputsReady = start.run.input.every(
					({ resolution: input }) => input.type === "materials" || input.ready,
				);
				if (!start.run.enable || !nonMaterialInputsReady)
					return "blocked-condition" as const;
				const hardConditions = yield* Effect.result(
					assertLineEnqueueConditionsFx({
						resolution: start,
						runtime,
					}),
				);
				if (Result.isFailure(hardConditions)) return "blocked-condition" as const;
				return yield* readQueuedLineSupplyStatusFx({
					request,
					requests: allRequests,
					start,
					runtime,
				});
			});
			return {
				requestId: request.id,
				lineUid: request.lineUid,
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
