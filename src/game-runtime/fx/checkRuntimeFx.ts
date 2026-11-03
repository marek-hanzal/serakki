import { checkLineSelectionStatesFn } from "~/production-line/fn/checkLineSelectionStatesFn";
import { SpaceSimulationCursorSchema } from "~/game-tick/schema/SpaceSimulationCursorSchema";
import { AtmosphereStateBySpaceSchema } from "~/atmosphere/schema/AtmosphereStateBySpaceSchema";
import { checkSpaceExecutionStatesFn } from "~/space/fn/checkSpaceExecutionStatesFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { checkCounterStatesFn } from "~/counter/fn/checkCounterStatesFn";
import { checkReactionStatesFn } from "~/reaction/fn/checkReactionStatesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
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
			return location.ownerItemId;
		case "job":
		case "reserved":
			return jobOwners.get(location.jobId);
		case "board":
		case "delivery":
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
	const geometryBySpace = new Map<IdSchema.Type, SpaceGeometry | undefined>();
	for (const item of runtime.items) {
		const location = readPhysicalRootOriginFn(item.location);
		if (location === undefined) continue;
		// One immutable validation pass shares definition lookup, never cell checks.
		if (!geometryBySpace.has(location.space))
			geometryBySpace.set(
				location.space,
				readBoardGeometryFn({
					config,
					runtime,
					space: location.space,
				}),
			);
		const geometry = geometryBySpace.get(location.space);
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
export const checkRuntimeFx = Effect.fnUntraced(function* ({ runtime }: CheckRuntimeProps) {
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
			...(runtime.spaceSimulationCursor === undefined ||
			SpaceSimulationCursorSchema.safeParse(runtime.spaceSimulationCursor).success
				? []
				: [
						{
							type: RuntimeCheckIssueEnumSchema.enum.SpaceSimulationCursor,
						},
					]),
			...checkCounterStatesFn(runtime),
			...checkReactionStatesFn(runtime),
			...checkLineSelectionStatesFn({
				runtime,
				config,
			}),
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
			...checkRuntimeItemSchedulesFn(runtime),
			...defaultLineIssues,
			...inputLocationIssues,
			...deliveryIssues,
			...jobIssues,
			...locationIssues,
		],
	} satisfies RuntimeCheckResultSchema.Type;
});
