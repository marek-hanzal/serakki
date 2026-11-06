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
import { Effect, Option } from "effect";
import { SpaceExecutionChecksFx } from "~/space/context/SpaceExecutionChecksFx";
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
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { indexRuntimeValidationItemsFn } from "~/game-runtime/fn/indexRuntimeValidationItemsFn";

export namespace checkRuntimeFx {
	/** Internal evidence supplied only by the session's successful validation owner. */
	export interface Baseline {
		readonly runtime: RuntimeSchema.Type;
		readonly config: GameConfig;
		readonly validatedItems: Pick<WeakSet<RuntimeItemSchema.Type>, "has">;
	}
}

interface CheckRuntimeProps {
	runtime: RuntimeSchema.Type;
	baseline?: checkRuntimeFx.Baseline;
}

const hasSameOwnershipFn = (before: LocationSchema.Type, after: LocationSchema.Type) =>
	match(before)
		.with(
			{
				scope: P.union("board", "delivery"),
			},
			() => after.scope === "board" || after.scope === "delivery",
		)
		.with(
			{
				scope: "input",
			},
			(location) => after.scope === "input" && location.ownerItemId === after.ownerItemId,
		)
		.with(
			{
				scope: P.union("job", "reserved"),
			},
			(location) =>
				(after.scope === "job" || after.scope === "reserved") &&
				location.jobId === after.jobId,
		)
		.exhaustive();

/** Inventory validity reads reference Spaces and scope, never grid coordinates or travel progress. */
const hasSameInventoryLocationFn = (before: LocationSchema.Type, after: LocationSchema.Type) =>
	match([
		before,
		after,
	] as const)
		.with(
			[
				{
					scope: "board",
				},
				{
					scope: "board",
				},
			],
			([left, right]) => left.space === right.space,
		)
		.with(
			[
				{
					scope: "delivery",
					phase: "outbound",
				},
				{
					scope: "delivery",
					phase: "outbound",
				},
			],
			([left, right]) => left.origin.space === right.origin.space,
		)
		.with(
			[
				{
					scope: "delivery",
					phase: "returning",
				},
				{
					scope: "delivery",
					phase: "returning",
				},
			],
			([left, right]) =>
				left.origin.space === right.origin.space &&
				left.returnFrom.space === right.returnFrom.space,
		)
		.with(
			[
				{
					scope: P.union("input", "job", "reserved"),
				},
				{
					scope: P.union("input", "job", "reserved"),
				},
			],
			() => true,
		)
		.otherwise(() => false);

const readChangedSpaceExecutionsFn = (
	previous: RuntimeSchema.Type,
	runtime: RuntimeSchema.Type,
): ReadonlySet<IdSchema.Type> | undefined => {
	// Registry identity covers both definition rebinding and instance removal.
	if (previous.spaceUidByInstance !== runtime.spaceUidByInstance) return undefined;
	const before = previous.spaceExecutionByInstance ?? {};
	const after = runtime.spaceExecutionByInstance ?? {};
	const spaces = new Set<IdSchema.Type>();
	for (const space of new Set([
		...Object.keys(runtime.spaceUidByInstance),
		...Object.keys(after),
	])) {
		// Presence matters even for malformed undefined values.
		if (
			Object.hasOwn(before, space) !== Object.hasOwn(after, space) ||
			before[space] !== after[space]
		)
			spaces.add(space);
	}
	return spaces;
};

/** Reuse only proven immutable inputs; a changed global relationship still checks the whole candidate. */
const readCheckScopeFx = (
	runtime: RuntimeSchema.Type,
	baseline: checkRuntimeFx.Baseline | undefined,
) =>
	Effect.sync(() => {
		if (baseline === undefined)
			return {
				items: runtime.items,
				sameIds: false,
				sameDefinitions: false,
				sameOwnership: false,
				sameLocations: false,
				sameInventories: false,
				spaces: undefined,
			};
		const previous = baseline.runtime;
		let sameIds = previous.items.length === runtime.items.length;
		let sameDefinitions = sameIds;
		let sameOwnership = sameIds;
		let sameLocations = sameIds && previous.spaceUidByInstance === runtime.spaceUidByInstance;
		let sameInventories =
			sameLocations &&
			previous.currentSpace === runtime.currentSpace &&
			previous.previousSpace === runtime.previousSpace;
		const items: RuntimeItemSchema.Type[] = [];
		for (const [index, item] of runtime.items.entries()) {
			if (!baseline.validatedItems.has(item)) items.push(item);
			const before = previous.items[index];
			if (before === undefined || before.id !== item.id) {
				sameIds = false;
				sameDefinitions = false;
				sameOwnership = false;
				sameLocations = false;
				sameInventories = false;
				continue;
			}
			if (before === item) continue;
			if (before.item !== item.item) sameDefinitions = false;
			if (before.inventories !== item.inventories) sameInventories = false;
			// biome-ignore lint/plugin/review-if-heavy-block: Definition, inventory, location and ownership reuse have separate proofs. Unchanged location skips only the location-dependent checks.
			if (before.location === item.location) continue;
			if (sameInventories && !hasSameInventoryLocationFn(before.location, item.location))
				sameInventories = false;
			if (sameOwnership && !hasSameOwnershipFn(before.location, item.location))
				sameOwnership = false;
			if (
				readPhysicalRootOriginFn(before.location) !==
				readPhysicalRootOriginFn(item.location)
			)
				sameLocations = false;
		}
		if (sameOwnership && previous.jobs !== runtime.jobs) {
			sameOwnership =
				previous.jobs.length === runtime.jobs.length &&
				runtime.jobs.every(
					(job, index) =>
						job.id === previous.jobs[index]?.id &&
						job.ownerItemId === previous.jobs[index]?.ownerItemId,
				);
		}

		return {
			items,
			sameIds,
			sameDefinitions,
			sameOwnership,
			sameLocations,
			sameInventories,
			spaces: readChangedSpaceExecutionsFn(previous, runtime),
		};
	});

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

/** Direct checks are complete; a session-issued receipt permits reuse of unchanged valid inputs. */
export const checkRuntimeFx = Effect.fnUntraced(function* ({
	runtime,
	baseline,
}: CheckRuntimeProps) {
	const config = yield* GameConfigFx;
	const scope = yield* readCheckScopeFx(
		runtime,
		baseline?.config === config ? baseline : undefined,
	);
	const itemIdIssues = scope.sameIds ? [] : checkRuntimeItemIdsFn(runtime);
	const defaultLineIssues =
		scope.sameDefinitions &&
		baseline?.runtime.defaultProductionByOwnerItemId === runtime.defaultProductionByOwnerItemId
			? []
			: checkRuntimeDefaultLinesFn({
					runtime,
				});
	const itemIndex = indexRuntimeValidationItemsFn(runtime);
	const inputLocationIssues = checkRuntimeInputLocationsFn({
		runtime,
		itemIndex,
	});
	const deliveryIssues = checkRuntimeDeliveriesFn({
		runtime,
		itemIndex,
	});
	const jobIssues = checkRuntimeJobsFn({
		runtime,
		itemIndex,
	});
	const locationIssues = scope.sameLocations ? [] : checkRuntimeLocationsFn(runtime, config);
	const spaceChecks = Option.getOrUndefined(yield* Effect.serviceOption(SpaceExecutionChecksFx));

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
			...checkCounterStatesFn(runtime, scope.items),
			...checkReactionStatesFn(runtime, scope.items),
			...checkLineSelectionStatesFn({
				runtime,
				config,
				items: scope.items,
				spaces: scope.spaces,
			}),
			...checkSpaceExecutionStatesFn({
				runtime,
				config,
				spaces: scope.spaces,
				checks: spaceChecks,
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
			...(scope.sameInventories
				? []
				: checkInventoriesFn({
						runtime,
						config,
					})),
			...itemIdIssues,
			...(scope.sameOwnership ? [] : checkRuntimeOwnershipCyclesFn(runtime)),
			...checkRuntimeItemSchedulesFn(runtime, scope.items),
			...defaultLineIssues,
			...inputLocationIssues,
			...deliveryIssues,
			...jobIssues,
			...locationIssues,
		],
	} satisfies RuntimeCheckResultSchema.Type;
});
