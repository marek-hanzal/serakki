import { Effect, Option } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import type { JobStatusEnumSchema } from "~/production-job/schema/JobStatusEnumSchema";
import { narrowLineOwnerItemFn } from "~/production-job/fn/narrowLineOwnerItemFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

interface ItemDetailActiveJob {
	readonly jobId: IdSchema.Type;
	readonly productionUid: IdSchema.Type;
	readonly status: JobStatusEnumSchema.Type;
}

export namespace readItemDetailJobsFx {
	export interface Props {
		readonly itemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export type Result =
		| {
				readonly kind: "available";
				readonly active: readonly ItemDetailActiveJob[];
		  }
		| {
				readonly kind: "unavailable";
		  };
}

const unavailable = {
	kind: "unavailable",
} as const satisfies readItemDetailJobsFx.Result;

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
	for (const line of lineOwner.production?.lines ?? []) {
		if (!workLineUids.has(line.uid)) continue;
		const visible = (yield* evaluateConditionGateFx({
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

/** Projects currently paid work for one exact owner. */
export const readItemDetailJobsFx = Effect.fnUntraced(function* ({
	itemId,
	runtime,
}: readItemDetailJobsFx.Props) {
	const owner = runtime.items.find((candidate) => candidate.id === itemId);
	if (owner === undefined) return unavailable;
	const allActive = runtime.jobs.filter((job) => job.ownerItemId === owner.id);
	const lineOwner = narrowLineOwnerItemFn(owner.item);
	if (Option.isNone(lineOwner) && allActive.length === 0) return unavailable;
	const boundLines = owner.item.production?.lines ?? [];
	const visibleWorkLineUids = yield* readVisibleWorkLineUidsFx({
		lineOwner: owner.item,
		owner,
		runtime,
		workLineUids: new Set([
			...allActive.map((job) => job.productionUid),
		]),
	});
	const active = yield* Effect.forEach(
		allActive.filter((job) => visibleWorkLineUids.has(job.productionUid)),
		(job) =>
			Effect.gen(function* () {
				const line = boundLines.find((line) => line.uid === job.productionUid);
				if (line === undefined)
					return yield* Effect.die(new Error(`Job ${job.id} Production is missing.`));
				return {
					jobId: job.id,
					productionUid: job.productionUid,
					status: yield* resolveActiveJobStatusFx({
						job,
						runtime,
					}),
				};
			}),
	);
	return {
		kind: "available",
		active,
	} satisfies readItemDetailJobsFx.Result;
});
