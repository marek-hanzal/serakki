import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import { LineExecutionNotFoundError } from "~/line-execution/error/LineExecutionNotFoundError";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { indexLineInputDeliveryClaimsFn } from "~/production-delivery/fn/indexLineInputDeliveryClaimsFn";
import type { readLineInputDeliveryClaimsFn } from "~/production-delivery/fn/readLineInputDeliveryClaimsFn";
import { isExpiredLineInputFn } from "~/production-input/fn/isExpiredLineInputFn";
import { resolveBoardItemLineFx } from "~/line-execution/fx/resolveBoardItemLineFx";
import type { readBoardItemLineFx } from "~/line-execution/fx/readBoardItemLineFx";
export namespace createLineAdmissionSnapshotFx {
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly readItemFx: (props: {
			readonly itemId: IdSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) => Effect.Effect<RuntimeItemSchema.Type, ItemNotFoundError>;
		readonly readLineFx: (
			props: readBoardItemLineFx.Props,
		) => Effect.Effect<
			resolveBoardItemLineFx.Result,
			ItemNotFoundError | ItemNotOnBoardError | LineExecutionNotFoundError
		>;
		readonly readClaimsFx: (
			props: readBoardItemLineFx.Props & {
				readonly inputIndex?: number;
			},
		) => Effect.Effect<readonly readLineInputDeliveryClaimsFn.Claim[]>;
		readonly hasExpiredInputFx: (props: readBoardItemLineFx.Props) => Effect.Effect<boolean>;
	}
}

/** Shares only structural reads for one pinned Runtime; rules and input plans remain live reads. */
export const createLineAdmissionSnapshotFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
) {
	let itemsById: Map<IdSchema.Type, RuntimeItemSchema.Type> | undefined;
	let linesByOwner:
		| Map<IdSchema.Type, Map<IdSchema.Type, resolveBoardItemLineFx.Result>>
		| undefined;
	let claimsByOwner: indexLineInputDeliveryClaimsFn.Output | undefined;
	let expiredByOwner: Map<IdSchema.Type, Set<IdSchema.Type>> | undefined;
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
		if (itemsById === undefined) {
			itemsById = new Map();
			for (const item of runtime.items) {
				// The ordinary reader chooses the first occurrence, including malformed snapshots.
				if (!itemsById.has(item.id)) itemsById.set(item.id, item);
			}
		}
		const item = itemsById.get(itemId);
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
		readItemFx,
		readLineFx: Effect.fnUntraced(function* ({
			ownerItemId,
			executionUid,
			runtime: candidate,
		}: readBoardItemLineFx.Props) {
			yield* assertRuntimeFx(candidate);
			const cached = linesByOwner?.get(ownerItemId)?.get(executionUid);
			if (cached !== undefined) return cached;
			const item = yield* readItemFx({
				itemId: ownerItemId,
				runtime: candidate,
			});
			const resolved = yield* resolveBoardItemLineFx({
				item,
				executionUid,
			});
			linesByOwner ??= new Map();
			let byLine = linesByOwner.get(ownerItemId);
			if (byLine === undefined) {
				byLine = new Map();
				linesByOwner.set(ownerItemId, byLine);
			}
			byLine.set(executionUid, resolved);
			return resolved;
		}),
		readClaimsFx: Effect.fnUntraced(function* ({
			ownerItemId,
			executionUid,
			inputIndex,
			runtime: candidate,
		}: readBoardItemLineFx.Props & {
			readonly inputIndex?: number;
		}) {
			yield* assertRuntimeFx(candidate);
			claimsByOwner ??= indexLineInputDeliveryClaimsFn(runtime);
			const claims = claimsByOwner.get(ownerItemId)?.get(executionUid) ?? [];
			return inputIndex === undefined
				? claims
				: claims.filter((claim) => claim.inputIndex === inputIndex);
		}),
		hasExpiredInputFx: Effect.fnUntraced(function* ({
			ownerItemId,
			executionUid,
			runtime: candidate,
		}: readBoardItemLineFx.Props) {
			yield* assertRuntimeFx(candidate);
			if (expiredByOwner === undefined) {
				expiredByOwner = new Map();
				for (const item of runtime.items) {
					if (!isExpiredLineInputFn(item)) continue;
					let lines = expiredByOwner.get(item.location.ownerItemId);
					if (lines === undefined) {
						lines = new Set();
						expiredByOwner.set(item.location.ownerItemId, lines);
					}
					lines.add(item.location.executionUid);
				}
			}
			return expiredByOwner.get(ownerItemId)?.has(executionUid) ?? false;
		}),
	};
	return snapshot;
});
