import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import type { LocationUnavailableIssueSchema } from "~/game-runtime/schema/LocationUnavailableIssueSchema";
import { checkInventoriesFn } from "~/space/fn/checkInventoriesFn";
import { checkRuntimeItemSchedulesFn } from "~/item-schedule/fn/checkRuntimeItemSchedulesFn";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { DuplicateItemIdIssueSchema } from "~/game-runtime/schema/DuplicateItemIdIssueSchema";
import type { ItemOwnershipCycleIssueSchema } from "~/game-runtime/schema/ItemOwnershipCycleIssueSchema";
import { ItemUnitsIssueReasonEnumSchema } from "~/game-runtime/schema/ItemUnitsIssueReasonEnumSchema";
import type { ItemUnitsIssueSchema } from "~/game-runtime/schema/ItemUnitsIssueSchema";
import type { LocationOccupiedIssueSchema } from "~/game-runtime/schema/LocationOccupiedIssueSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { RuntimeCheckResultSchema } from "~/game-runtime/schema/RuntimeCheckResultSchema";
import { indexGridLocationClaimsFn } from "~/item-location/fn/indexGridLocationClaimsFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { checkRuntimeDeliveriesFn } from "~/production-delivery/fn/checkRuntimeDeliveriesFn";
import { checkRuntimeInputLocationsFn } from "~/production-input/fn/checkRuntimeInputLocationsFn";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";
import { checkRuntimeDefaultLinesFn } from "~/production-line/fn/checkRuntimeDefaultLinesFn";

interface CheckRuntimeProps {
	runtime: RuntimeSchema.Type;
}

const checkRuntimeItemUnitsFn = (runtime: RuntimeSchema.Type) => {
	const issues: ItemUnitsIssueSchema.Type[] = [];

	for (const item of runtime.items) {
		if (item.remainingUnits === undefined) continue;
		const amount = item.item.units?.amount;
		if (amount === undefined) {
			issues.push({
				type: RuntimeCheckIssueEnumSchema.enum.ItemUnits,
				itemId: item.id,
				remainingUnits: item.remainingUnits,
				reason: ItemUnitsIssueReasonEnumSchema.enum.MissingConfig,
			});
			continue;
		}
		if (item.remainingUnits > amount) {
			issues.push({
				type: RuntimeCheckIssueEnumSchema.enum.ItemUnits,
				itemId: item.id,
				amount,
				remainingUnits: item.remainingUnits,
				reason: ItemUnitsIssueReasonEnumSchema.enum.ExceedsAmount,
			});
			continue;
		}
		if (item.remainingUnits === amount) {
			issues.push({
				type: RuntimeCheckIssueEnumSchema.enum.ItemUnits,
				itemId: item.id,
				amount,
				remainingUnits: item.remainingUnits,
				reason: ItemUnitsIssueReasonEnumSchema.enum.FullState,
			});
			continue;
		}
	}

	return issues;
};

const checkRuntimeItemIdsFn = (runtime: RuntimeSchema.Type) => {
	const occurrences = new Map<IdSchema.Type, number>();
	for (const item of runtime.items) {
		occurrences.set(item.id, (occurrences.get(item.id) ?? 0) + 1);
	}

	// Map insertion order preserves the first occurrence, not the first repeated occurrence.
	const issues: DuplicateItemIdIssueSchema.Type[] = [];
	for (const [itemId, count] of occurrences) {
		if (count < 2) continue;
		issues.push({
			itemId,
			type: RuntimeCheckIssueEnumSchema.enum.DuplicateItemId,
		});
	}

	return issues;
};

const checkRuntimeOwnershipCyclesFn = (runtime: RuntimeSchema.Type) => {
	const issues: ItemOwnershipCycleIssueSchema.Type[] = [];
	const jobOwners = new Map<IdSchema.Type, IdSchema.Type>();
	for (const job of runtime.jobs) {
		if (!jobOwners.has(job.id)) jobOwners.set(job.id, job.ownerItemId);
	}
	const parents = new Map<IdSchema.Type, IdSchema.Type | undefined>();
	for (const item of runtime.items) {
		// Other checkers report duplicate and missing identities; follow their first-owner resolution.
		if (parents.has(item.id)) continue;
		parents.set(
			item.id,
			match(item.location)
				.with(
					{
						scope: "input",
					},
					(location) => location.ownerItemId,
				)
				.with(
					{
						scope: P.union("job", "reserved"),
					},
					(location) => jobOwners.get(location.jobId),
				)
				.with(
					{
						scope: P.union("board", "delivery", "terminal"),
					},
					() => undefined,
				)
				.exhaustive(),
		);
	}
	const settled = new Set<IdSchema.Type>();
	for (const itemId of parents.keys()) {
		const path: IdSchema.Type[] = [];
		const positions = new Map<IdSchema.Type, number>();
		let current: IdSchema.Type | undefined = itemId;
		while (current !== undefined && parents.has(current) && !settled.has(current)) {
			const position = positions.get(current);
			if (position !== undefined) {
				issues.push({
					type: RuntimeCheckIssueEnumSchema.enum.ItemOwnershipCycle,
					itemIds: path.slice(position),
				});
				break;
			}
			positions.set(current, path.length);
			path.push(current);
			current = parents.get(current);
		}
		// Each ancestry is visited once, including trees feeding an already reported cycle.
		for (const visited of path) settled.add(visited);
	}
	return issues;
};

/** Commit and hydration use loaded geometry for occupied cells, leases and retained work origins. */
const checkRuntimeLocationsFn = (runtime: RuntimeSchema.Type, config: GameConfig) => {
	const occupancyIssues: LocationOccupiedIssueSchema.Type[] = [];
	const geometryIssues: LocationUnavailableIssueSchema.Type[] = [];
	const claimsByLocation = indexGridLocationClaimsFn(
		readGridLocationClaimsFn({
			runtime,
		}),
	);
	for (const claims of claimsByLocation.values()) {
		const first = claims[0];
		if (claims.length <= 1 || first === undefined) continue;
		occupancyIssues.push({
			itemIds: claims.map((claim) => claim.itemId),
			location: first.location,
			type: RuntimeCheckIssueEnumSchema.enum.LocationOccupied,
		});
	}
	for (const item of runtime.items) {
		const location = readPhysicalRootOriginFn(item.location);
		if (location === undefined) continue;
		const geometry = readBoardGeometryFn({
			config,
			runtime,
			space: location.space,
		});
		// Missing instance ownership has its own issue. Delivery.returnFrom is a historical point, not a cell lease.
		if (
			geometry === undefined ||
			isSpaceCellFn({
				geometry,
				position: location.position,
			})
		)
			continue;
		geometryIssues.push({
			type: RuntimeCheckIssueEnumSchema.enum.LocationUnavailable,
			itemId: item.id,
			location,
		});
	}

	return [
		...occupancyIssues,
		...geometryIssues,
	];
};

/** Runs every explicit invariant checker against one candidate runtime. */
export const checkRuntimeFx = Effect.fn("checkRuntimeFx")(function* ({
	runtime,
}: CheckRuntimeProps) {
	const config = yield* GameConfigFx;
	const itemUnitIssues = checkRuntimeItemUnitsFn(runtime);
	const itemIdIssues = checkRuntimeItemIdsFn(runtime);
	const defaultLineIssues = checkRuntimeDefaultLinesFn({
		runtime,
	});
	const inputLocationIssues = checkRuntimeInputLocationsFn({
		runtime,
	});
	const deliveryIssues = checkRuntimeDeliveriesFn({
		runtime,
	});
	const jobIssues = checkRuntimeJobsFn({
		runtime,
	});
	const locationIssues = checkRuntimeLocationsFn(runtime, config);

	return {
		issues: [
			...Object.entries(runtime.atmosphereBySpace ?? {})
				.filter(
					([space, state]) =>
						runtime.spaceUidByInstance[space] === undefined ||
						!config.atmospheres.some((a) => a.uid === state.atmosphereUid) ||
						(state.transition?.fromAtmosphereUid !== undefined &&
							!config.atmospheres.some(
								(a) => a.uid === state.transition?.fromAtmosphereUid,
							)),
				)
				.map(([space]) => ({
					type: RuntimeCheckIssueEnumSchema.enum.AtmosphereState,
					space,
				})),
			...(runtime.currentPlaylistUid !== undefined &&
			!Object.hasOwn(config.music?.playlists ?? {}, runtime.currentPlaylistUid)
				? [
						{
							type: RuntimeCheckIssueEnumSchema.enum.CurrentPlaylistMissing,
							playlistUid: runtime.currentPlaylistUid,
						},
					]
				: []),
			...checkInventoriesFn({
				runtime,
				config,
			}),
			...itemUnitIssues,
			...itemIdIssues,
			...checkRuntimeOwnershipCyclesFn(runtime),
			...checkRuntimeItemSchedulesFn(runtime),
			...defaultLineIssues,
			...inputLocationIssues,
			...deliveryIssues,
			...jobIssues,
			...locationIssues,
		],
	} satisfies RuntimeCheckResultSchema.Type;
});
