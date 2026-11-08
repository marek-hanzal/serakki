import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { ProductionLineNotFoundError } from "~/production/error/ProductionLineNotFoundError";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { resolveBoardItemLineFx } from "~/production-job/fx/resolveBoardItemLineFx";
import type { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
export namespace createLineAdmissionSnapshotFx {
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly readJobsFx: (props: {
			readonly ownerItemId: IdSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) => Effect.Effect<readonly JobSchema.Type[]>;
		readonly readItemFx: (props: {
			readonly itemId: IdSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) => Effect.Effect<RuntimeItemSchema.Type, ItemNotFoundError>;
		readonly readLineFx: (
			props: readBoardItemLineFx.Props,
		) => Effect.Effect<
			resolveBoardItemLineFx.Result,
			ItemNotFoundError | ProductionLineNotFoundError
		>;
	}
}

/** Shares only structural reads for one pinned Runtime; rules and input plans remain live reads. */
export const createLineAdmissionSnapshotFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
) {
	const itemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	let itemsPrepared = false;
	let itemsById: Map<IdSchema.Type, RuntimeItemSchema.Type> | undefined;
	let jobsByOwner: Map<IdSchema.Type, readonly JobSchema.Type[]> | undefined;
	const emptyJobs: readonly JobSchema.Type[] = [];

	let linesByOwner:
		| Map<IdSchema.Type, Map<IdSchema.Type, resolveBoardItemLineFx.Result>>
		| undefined;
	const assertRuntimeFx = (candidate: RuntimeSchema.Type) =>
		candidate === runtime
			? Effect.void
			: Effect.die(new Error("Line admission snapshot does not match Runtime."));

	const readItemFx = Effect.fnUntraced(function* ({
		itemId,
		runtime: candidate,
	}: {
		readonly itemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}) {
		yield* assertRuntimeFx(candidate);
		let item: RuntimeItemSchema.Type | undefined;
		if (itemIndex === undefined) {
			if (itemsById === undefined) {
				itemsById = new Map();
				for (const item of runtime.items) {
					// The ordinary reader chooses the first occurrence, including malformed snapshots.
					if (!itemsById.has(item.id)) itemsById.set(item.id, item);
				}
			}
			item = itemsById.get(itemId);
		} else {
			if (!itemsPrepared) {
				itemIndex.readPopulationFn(runtime.items);
				itemsPrepared = true;
			}
			item = runtime.items[itemIndex.findSlotFn(runtime.items, itemId)];
		}
		if (item === undefined)
			return yield* Effect.fail(
				new ItemNotFoundError({
					itemId,
				}),
			);
		return item;
	});
	const snapshot: createLineAdmissionSnapshotFx.Result = {
		runtime,
		readJobsFx: Effect.fnUntraced(function* ({
			ownerItemId,
			runtime: candidate,
		}: {
			readonly ownerItemId: IdSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) {
			yield* assertRuntimeFx(candidate);
			if (jobsByOwner === undefined) {
				const index = new Map<IdSchema.Type, JobSchema.Type[]>();
				for (const job of runtime.jobs) {
					const jobs = index.get(job.ownerItemId);
					if (jobs === undefined)
						index.set(job.ownerItemId, [
							job,
						]);
					else jobs.push(job);
				}
				jobsByOwner = index;
			}
			return jobsByOwner.get(ownerItemId) ?? emptyJobs;
		}),
		readItemFx,
		readLineFx: Effect.fnUntraced(function* ({
			ownerItemId,
			productionUid,
			runtime: candidate,
		}: readBoardItemLineFx.Props) {
			yield* assertRuntimeFx(candidate);
			const cached = linesByOwner?.get(ownerItemId)?.get(productionUid);
			if (cached !== undefined) return cached;
			const item = yield* readItemFx({
				itemId: ownerItemId,
				runtime: candidate,
			});
			const resolved = yield* resolveBoardItemLineFx({
				item,
				productionUid,
			});
			linesByOwner ??= new Map();
			let byLine = linesByOwner.get(ownerItemId);
			if (byLine === undefined) {
				byLine = new Map();
				linesByOwner.set(ownerItemId, byLine);
			}
			byLine.set(productionUid, resolved);
			return resolved;
		}),
	};
	return snapshot;
});
