import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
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
import type { LocationUnavailableIssueSchema } from "~/game-runtime/schema/LocationUnavailableIssueSchema";
import { checkInventoriesFn } from "~/space/fn/checkInventoriesFn";
import { checkRuntimeItemSchedulesFn } from "~/item-schedule/fn/checkRuntimeItemSchedulesFn";
import { Effect, Option } from "effect";
import { SpaceExecutionChecksFx } from "~/space/context/SpaceExecutionChecksFx";
import { match, P } from "ts-pattern";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { DuplicateItemIdIssueSchema } from "~/game-runtime/schema/DuplicateItemIdIssueSchema";
import type { LocationOccupiedIssueSchema } from "~/game-runtime/schema/LocationOccupiedIssueSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { RuntimeCheckResultSchema } from "~/game-runtime/schema/RuntimeCheckResultSchema";
import { indexGridLocationClaimsFn } from "~/item-location/fn/indexGridLocationClaimsFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";
import { checkRuntimeDefaultLinesFn } from "~/production-job/fn/checkRuntimeDefaultLinesFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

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
				sameLocations: false,
				sameInventories: false,
				spaces: undefined,
			};
		const previous = baseline.runtime;
		let sameIds = previous.items.length === runtime.items.length;
		let sameDefinitions = sameIds;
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
				sameLocations = false;
				sameInventories = false;
				continue;
			}
			if (before === item) continue;
			if (before.item !== item.item) sameDefinitions = false;
			if (before.inventories !== item.inventories) sameInventories = false;
			// Definition, Inventory and location reuse have separate immutable-input proofs.
			// biome-ignore lint/plugin/review-if-heavy-block: These independent immutable-input guards establish different validation proofs, not variants of one decision.
			if (before.location === item.location) continue;
			if (before.location.space !== item.location.space) sameInventories = false;
			sameLocations = false;
		}

		return {
			items,
			sameIds,
			sameDefinitions,
			sameLocations,
			sameInventories,
			spaces: readChangedSpaceExecutionsFn(previous, runtime),
		};
	});

/** Resolve only referenced owners; shared ordinals still read values from this exact candidate. */
const readJobOwnersFx = Effect.fnUntraced(function* (runtime: RuntimeSchema.Type) {
	if (runtime.jobs.length === 0 && runtime.jobQueue.length === 0) return undefined;
	const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	if (index === undefined) return undefined;
	index.readPopulationFn(runtime.items);
	const byId = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	for (const entries of [
		runtime.jobs,
		runtime.jobQueue,
	])
		for (const { ownerItemId } of entries) {
			if (byId.has(ownerItemId)) continue;
			const owner = runtime.items[index.findSlotFn(runtime.items, ownerItemId)];
			if (owner !== undefined) byId.set(ownerItemId, owner);
		}
	return {
		runtime,
		byId,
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

/** Commit and hydration use loaded geometry for every occupied Board cell. */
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
		const location = item.location;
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
		// Missing initialized instances have their own Inventory issue.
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
	const jobIssues = checkRuntimeJobsFn({
		runtime,
		owners: yield* readJobOwnersFx(runtime),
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
			...checkRuntimeItemSchedulesFn(runtime, scope.items),
			...defaultLineIssues,
			...jobIssues,
			...locationIssues,
		],
	} satisfies RuntimeCheckResultSchema.Type;
});
