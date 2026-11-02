import { createSpaceExecutionStateFx } from "~/space/fx/createSpaceExecutionStateFx";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { destroyInventoriesFx } from "~/space/fx/destroyInventoriesFx";
import { Effect } from "effect";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { createRuntimeItemIdFx } from "~/game-runtime/fx/createRuntimeItemIdFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { readRuntimeOwnershipClosureFn } from "~/game-runtime/fn/readRuntimeOwnershipClosureFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { readDeliveryTravelDurationMsFn } from "~/production-delivery/fn/readDeliveryTravelDurationMsFn";

export namespace resetSpaceRuntimeFx {
	export interface Props {
		readonly runtime: RuntimeSchema.Type;
		/** Pre-settlement ancestry for owners/jobs already detached from the current draft. */
		readonly ownershipRuntime?: RuntimeSchema.Type;
		readonly space: string;
		readonly spaceUid: IdSchema.Type;
		readonly creatingOwnerItemId?: IdSchema.Type;
	}
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly removed: readonly RuntimeItemSchema.Type[];
		readonly evacuation?: GameEventSchema.CurrentSpaceChanged;
	}
}

/** A board owns its physical roots and complete input/job trees. */
const readDiscardedIdsFn = (runtime: RuntimeSchema.Type, space: string) => {
	const rootItemIds = new Set(
		runtime.items
			.filter(({ location }) => readPhysicalRootOriginFn(location)?.space === space)
			.map((item) => item.id),
	);
	const { ownerItemIds: itemIds, jobIds } = readRuntimeOwnershipClosureFn({
		rootItemIds,
		items: runtime.items,
		jobs: runtime.jobs,
	});
	return {
		itemIds,
		jobIds,
	};
};

/** Plans destructive replacement of one space. No refunds, completion outputs or expiry effects run. */
export const resetSpaceRuntimeFx = Effect.fn("resetSpaceRuntimeFx")(function* ({
	runtime,
	ownershipRuntime = runtime,
	space,
	spaceUid,
	creatingOwnerItemId,
}: resetSpaceRuntimeFx.Props) {
	const config = yield* GameConfigFx;
	const definition = config.spaces?.find((entry) => entry.uid === spaceUid);
	if (definition === undefined)
		return yield* Effect.fail(
			new SpaceNotFoundError({
				spaceUid,
			}),
		);
	if (!Object.hasOwn(runtime.spaceUidByInstance, space)) {
		const global = config.spaces?.some(
			({ uid }) =>
				readSpaceInstanceIdFn({
					spaceUid: uid,
				}) === space,
		);
		const owned =
			creatingOwnerItemId !== undefined &&
			runtime.items.some(({ id }) => id === creatingOwnerItemId) &&
			space ===
				readSpaceInstanceIdFn({
					spaceUid,
					ownerItemId: creatingOwnerItemId,
				});
		if (!global && !owned)
			return yield* new SpaceNotFoundError({
				space,
			});
	}
	const execution = yield* createSpaceExecutionStateFx(definition);
	const executions = Object.fromEntries(
		Object.entries(runtime.spaceExecutionByInstance ?? {}).filter(([key]) => key !== space),
	);
	if (execution !== undefined) executions[space] = execution;
	const currentIds = new Set(runtime.items.map((item) => item.id));
	const currentJobIds = new Set(runtime.jobs.map((job) => job.id));
	const discarded = readDiscardedIdsFn(
		{
			...runtime,
			items: [
				...runtime.items,
				...ownershipRuntime.items.filter((item) => !currentIds.has(item.id)),
			],
			jobs: [
				...runtime.jobs,
				...ownershipRuntime.jobs.filter((job) => !currentJobIds.has(job.id)),
			],
		},
		space,
	);
	const removed = runtime.items.filter((item) => discarded.itemIds.has(item.id));
	const items: RuntimeItemSchema.Type[] = [];
	for (const item of runtime.items) {
		if (discarded.itemIds.has(item.id)) continue;
		const location = item.location;
		// A producer can travel after local autofill admission; its remote lease still belongs home.
		if (
			location.scope === "delivery" &&
			location.phase === "outbound" &&
			discarded.itemIds.has(location.target.ownerItemId)
		) {
			const owner =
				runtime.items.find((entry) => entry.id === location.target.ownerItemId) ??
				ownershipRuntime.items.find((entry) => entry.id === location.target.ownerItemId);
			const returnFrom = owner?.location.scope === "board" ? owner.location : location.origin;
			items.push(
				yield* reviseRuntimeItemFx({
					item: {
						...item,
						location: {
							scope: "delivery",
							phase: "returning",
							generation: location.generation + 1,
							origin: location.origin,
							returnFrom,
							remainingDurationMs: readDeliveryTravelDurationMsFn({
								from: returnFrom,
								to: location.origin,
							}),
						},
					},
				}),
			);
		} else items.push(item);
	}
	for (const cell of definition.board) {
		items.push(
			yield* createRuntimeItemFx({
				id: yield* createRuntimeItemIdFx(),
				item: yield* resolveItemFx({
					itemUid: cell.itemUid,
				}),
				location: {
					scope: "board",
					space,
					position: {
						x: cell.x,
						y: cell.y,
					},
				},
			}),
		);
	}
	const result: resetSpaceRuntimeFx.Result = {
		runtime: {
			...runtime,
			items,
			spaceExecutionByInstance: Object.keys(executions).length === 0 ? undefined : executions,
			...(runtime.atmosphereBySpace === undefined
				? {}
				: {
						atmosphereBySpace: Object.fromEntries(
							Object.entries(runtime.atmosphereBySpace).filter(
								([key]) => key !== space,
							),
						),
					}),
			spaceUidByInstance: {
				...runtime.spaceUidByInstance,
				[space]: spaceUid,
			},
			jobs: runtime.jobs.filter((job) => !discarded.jobIds.has(job.id)),
			jobQueue: runtime.jobQueue.filter(
				(request) => !discarded.itemIds.has(request.ownerItemId),
			),
			defaultProductionByOwnerItemId: Object.fromEntries(
				Object.entries(runtime.defaultProductionByOwnerItemId).filter(
					([id]) => !discarded.itemIds.has(id),
				),
			),
		},
		removed,
	};
	const destroyed = yield* destroyInventoriesFx({
		removedItems: removed,
		runtime: result.runtime,
		ownershipRuntime,
	});
	return {
		runtime: destroyed.runtime,
		evacuation: destroyed.evacuation,
		removed: [
			...removed,
			...destroyed.removed,
		],
	} satisfies resetSpaceRuntimeFx.Result;
});
