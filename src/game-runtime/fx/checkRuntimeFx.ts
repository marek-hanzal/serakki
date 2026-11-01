import { AtmosphereStateBySpaceSchema } from "~/atmosphere/schema/AtmosphereStateBySpaceSchema";
import { checkSpaceExecutionStatesFn } from "~/space/fn/checkSpaceExecutionStatesFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { checkCounterStatesFn } from "~/counter/fn/checkCounterStatesFn";
import { checkReactionStatesFn } from "~/reaction/fn/checkReactionStatesFn";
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
import type { LocationSchema } from "~/item-location/schema/LocationSchema";
import type { DuplicateItemIdIssueSchema } from "~/game-runtime/schema/DuplicateItemIdIssueSchema";
import type { ItemOwnershipCycleIssueSchema } from "~/game-runtime/schema/ItemOwnershipCycleIssueSchema";
import type { LocationOccupiedIssueSchema } from "~/game-runtime/schema/LocationOccupiedIssueSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { RuntimeCheckResultSchema } from "~/game-runtime/schema/RuntimeCheckResultSchema";
import { indexGridLocationClaimsFn } from "~/item-location/fn/indexGridLocationClaimsFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { checkRuntimeDeliveriesFn } from "~/production-delivery/fn/checkRuntimeDeliveriesFn";
import { checkRuntimeInputLocationsFn } from "~/production-input/fn/checkRuntimeInputLocationsFn";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";
import { checkRuntimeDefaultLinesFn } from "~/production-job/fn/checkRuntimeDefaultLinesFn";
import { RuntimeStackMaxDepth } from "~/game-runtime/constant/RuntimeStackMaxDepth";
import type { ItemStackIssueSchema } from "~/game-runtime/schema/ItemStackIssueSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

interface CheckRuntimeProps {
	runtime: RuntimeSchema.Type;
}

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

const readOwnershipParentFn = (
	location: LocationSchema.Type,
	jobOwners: ReadonlyMap<IdSchema.Type, IdSchema.Type>,
): IdSchema.Type | undefined => {
	// biome-ignore lint/plugin/no-switch: Profiled whole-runtime validation avoids ts-pattern work for every Item.
	switch (location.scope) {
		case "input":
		case "stack":
			return location.ownerItemId;
		case "job":
		case "reserved":
			return jobOwners.get(location.jobId);
		case "board":
		case "delivery":
		case "terminal":
			return undefined;
		default:
			return location satisfies never;
	}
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
		parents.set(item.id, readOwnershipParentFn(item.location, jobOwners));
	}
	const settled = new Set<IdSchema.Type>();
	for (const itemId of parents.keys()) {
		// Roots cannot form a cycle; neither roots nor settled ancestry need another scratch path.
		if (parents.get(itemId) === undefined || settled.has(itemId)) continue;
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

const checkRuntimeItemStacksFn = (runtime: RuntimeSchema.Type) => {
	const issues: ItemStackIssueSchema.Type[] = [];
	const itemIds = new Set(runtime.items.map(({ id }) => id));
	const predecessors = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	for (const item of runtime.items) {
		if (item.location.scope !== "stack") continue;
		const { ownerItemId } = item.location;
		if (!itemIds.has(ownerItemId))
			issues.push({
				type: RuntimeCheckIssueEnumSchema.enum.ItemStack,
				itemId: item.id,
				ownerItemId,
				reason: "owner-missing",
			});
		if (predecessors.has(ownerItemId))
			issues.push({
				type: RuntimeCheckIssueEnumSchema.enum.ItemStack,
				itemId: item.id,
				ownerItemId,
				reason: "multiple-predecessors",
			});
		else predecessors.set(ownerItemId, item);
	}
	// Pure stack cycles have no top and are reported by the shared ownership-cycle checker.
	for (const top of runtime.items) {
		if (top.location.scope === "stack" || !predecessors.has(top.id)) continue;
		const seen = new Set<IdSchema.Type>([
			top.id,
		]);
		let current = predecessors.get(top.id);
		while (current !== undefined && !seen.has(current.id)) {
			seen.add(current.id);
			current = predecessors.get(current.id);
		}
		if (seen.size > RuntimeStackMaxDepth)
			issues.push({
				type: RuntimeCheckIssueEnumSchema.enum.ItemStack,
				itemId: top.id,
				reason: "depth-exceeded",
				depth: seen.size,
				maxDepth: RuntimeStackMaxDepth,
			});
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
			...checkCounterStatesFn(runtime),
			...checkReactionStatesFn(runtime),
			...checkSpaceExecutionStatesFn({
				runtime,
				config,
			}),
			...Object.entries(runtime.atmosphereBySpace ?? {})
				.filter(([space, state]) => {
					if (
						!AtmosphereStateBySpaceSchema.valueType.safeParse(state).success ||
						!Object.hasOwn(runtime.spaceUidByInstance, space) ||
						!config.atmospheres.some((a) => a.uid === state.atmosphereUid)
					)
						return true;
					const sources = match(state.transition)
						.with(undefined, () => [])
						.with(
							{
								blend: P.select(P.nonNullable),
							},
							(blend) => [
								...blend.atmospheres.map(({ atmosphereUid }) => atmosphereUid),
								...match(blend.front)
									.with(undefined, () => [])
									.otherwise(({ atmosphereUid, fromAtmosphereUid }) => [
										atmosphereUid,
										fromAtmosphereUid,
									]),
							],
						)
						.with(
							{
								fromAtmosphereUid: P.select(P.string),
							},
							(uid) => [
								uid,
							],
						)
						.exhaustive();
					return sources.some((uid) => !config.atmospheres.some((a) => a.uid === uid));
				})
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
			...itemIdIssues,
			...checkRuntimeOwnershipCyclesFn(runtime),
			...checkRuntimeItemStacksFn(runtime),
			...runtime.items
				.filter((item) => item.location.scope === "terminal")
				.map((item) => ({
					type: RuntimeCheckIssueEnumSchema.enum.TransientItemLocation,
					itemId: item.id,
				})),
			...checkRuntimeItemSchedulesFn(runtime),
			...defaultLineIssues,
			...inputLocationIssues,
			...deliveryIssues,
			...jobIssues,
			...locationIssues,
		],
	} satisfies RuntimeCheckResultSchema.Type;
});
