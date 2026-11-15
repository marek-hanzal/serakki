import { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	SettlementTestUids as uids,
	itemOutcome,
	tableFn,
	spaceFn,
	configFn,
	spawnOwnerFx,
	settleFx,
} from "./OutcomeSettlement.test/fixture";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const counterChangeFn = (delta: number): CounterOutcomeSchema.Type => ({
	type: "counter",
	counterUid: uids.charge,
	delta,
});
const ownerCounters = [
	{
		uid: uids.charge,
		initial: 8,
		min: 0,
		max: 10,
	},
];

describe("Outcome settlement", () => {
	it("retains the complete mixed roll and owner origin while only publishing the last Space", () => {
		const outcome = tableFn([
			{
				type: "playlist",
				playlistUid: uids.ambient,
			},
			spaceFn({
				type: "space",
				spaceUid: uids.remote,
			}),
			{
				...itemOutcome,
			},
			spaceFn({
				type: "space",
				spaceUid: uids.room2,
			}),
			{
				type: "playlist",
				playlistUid: uids.night,
			},
			counterChangeFn(5),
			counterChangeFn(-10.25),
			counterChangeFn(0.1),
			counterChangeFn(0.2),
		]);
		const config = configFn(outcome, 3, ownerCounters);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				const origin = owner.location;
				const before = yield* readRuntimeFx();
				const original = structuredClone(before);
				Object.freeze(before.items);
				const resolved = yield* resolveOutcomeTableFx({
					definitions: config.items[uids.owner]!,
					ownerItemId: owner.id,
					origin,
					outcome,
				});
				const identity = yield* RuntimeIdAllocatorFx;
				const cursor = yield* identity.readCursor;
				const settled = yield* settleFx(outcome, owner.id);
				if (settled.type !== "success") throw new Error("Expected mixed settlement.");
				expect(before).toEqual(original);
				expect(settled.effects.filter(({ type }) => type === "counter")).toEqual(
					[
						[
							8,
							10,
						],
						[
							10,
							0,
						],
						[
							0,
							0.1,
						],
						[
							0.1,
							0.3,
						],
					].map(([previous, value]) => ({
						type: "counter",
						facts: [
							{
								type: "counter:changed",
								itemId: owner.id,
								itemUid: uids.owner,
								counterUid: uids.charge,
								previous: {
									min: 0,
									max: 10,
									value: previous,
								},
								state: {
									min: 0,
									max: 10,
									value,
								},
							},
						],
					})),
				);
				// Two new Space rows, one Item+revision and four effective Counter revisions share the issuer.
				expect(settled.runtime.items.find(({ id }) => id === owner.id)?.revision).toBe(
					cursor + 8,
				);
				expect(yield* identity.readCursor).toBe(cursor + 8);
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const repeatedOutcome = yield* settleFx(
					tableFn([
						{
							type: "playlist",
							playlistUid: uids.night,
						},
					]),
					owner.id,
				);
				const repeated = yield* (yield* CommittedTransitionsFx).read;
				const playlistOnly = yield* settleFx(
					tableFn([
						{
							type: "playlist",
							playlistUid: uids.quiet,
						},
					]),
					owner.id,
				);
				const navigationOnly = yield* settleFx(
					tableFn([
						spaceFn({
							type: "space",
							spaceUid: uids.remote,
						}),
					]),
					owner.id,
				);
				return {
					owner,
					origin,
					resolved,
					transition,
					repeated,
					repeatedOutcome,
					playlistOnly,
					navigationOnly,
					global: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.resolved).toEqual({
			origin: result.origin,
			placementOrigin: result.origin,
			outcome: [
				{
					type: "playlist",
					playlistUid: uids.ambient,
				},
				{
					type: "space",
					spaceUid: uids.remote,
				},
				{
					type: "item",
					itemUid: uids.reward,
					quantity: 1,
					placement: "drop",
					destination: undefined,
					target: undefined,
				},
				{
					type: "space",
					spaceUid: uids.room2,
				},
				{
					type: "playlist",
					playlistUid: uids.night,
				},
				...[
					5,
					-10.25,
					0.1,
					0.2,
				].map((delta) => ({
					type: "counter",
					counterUid: uids.charge,
					delta,
					itemId: result.owner.id,
					itemUid: uids.owner,
				})),
			],
		});
		const room = readSpaceInstanceIdFn({
			spaces: result.transition.runtime.spaces,
			spaceUid: uids.room2,
		});
		expect(result.transition.runtime.currentSpace).toBe(room);
		expect(result.transition.runtime.currentPlaylistUid).toBe(uids.night);
		expect(
			result.transition.runtime.items.find(({ id }) => id === result.owner.id)?.counters,
		).toEqual({
			[uids.charge]: {
				min: 0,
				max: 10,
				value: 0.3,
			},
		});
		expect(
			result.transition.events
				.filter((event) => event.type === "counter:changed")
				.map((event) => event.state.value),
		).toEqual([
			10,
			0,
			0.1,
			0.3,
		]);
		expect(result.repeated).toBe(result.transition);
		expect(result.repeatedOutcome.type).toBe("success");
		expect(result.playlistOnly).toMatchObject({
			type: "success",
			effects: [],
		});
		expect(result.navigationOnly).toMatchObject({
			type: "success",
			effects: [],
		});
		expect(result.global.currentPlaylistUid).toBe(uids.quiet);
		expect(result.transition.runtime.previousSpace).toBe(result.origin.space);
		expect(
			result.transition.runtime.items.find((item) => item.item.uid === uids.reward)?.location,
		).toMatchObject({
			space: result.origin.space,
		});
		expect(
			result.transition.events.filter((event) => event.type === "current-space:changed"),
		).toEqual([
			{
				type: "current-space:changed",
				previousSpace: result.origin.space,
				currentSpace: room,
			},
		]);
	});

	it("rolls navigation back with failed item placement, including repeated retries", () => {
		const first = tableFn([
			counterChangeFn(5),
			counterChangeFn(-10.25),
			{
				type: "playlist",
				playlistUid: uids.ambient,
			},
			spaceFn({
				type: "space",
				spaceUid: uids.remote,
			}),
		]);
		const outcome = OutcomeRollsSchema.parse({
			type: "roll",
			roll: readOutcomeRollsFn(first),
		});
		outcome.roll.push({
			chance: 1,
			outcome: [
				{
					type: "remove",
				},
				{
					...itemOutcome,
					quantity: {
						min: 2,
						max: 2,
					},
				},
				spaceFn({
					type: "space",
					spaceUid: uids.room2,
				}),
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				const before = yield* readRuntimeFx();
				const beforeTransition = yield* (yield* CommittedTransitionsFx).read;
				const first = yield* settleFx(outcome, owner.id);
				const second = yield* settleFx(outcome, owner.id);
				return {
					before,
					beforeTransition,
					afterTransition: yield* (yield* CommittedTransitionsFx).read,
					after: yield* readRuntimeFx(),
					first,
					second,
				};
			}).pipe(
				useGameFx({
					config: configFn(outcome, 1, ownerCounters),
				}),
			),
		);
		for (const attempt of [
			result.first,
			result.second,
		]) {
			expect(attempt).toMatchObject({
				type: "block",
				error: {
					_tag: "PlacementUnavailableError",
				},
			});
			expect(attempt).not.toHaveProperty("runtime");
			expect(attempt).not.toHaveProperty("effects");
		}
		expect(result.after).toEqual(result.before);
		expect(result.afterTransition).toBe(result.beforeTransition);
	});

	it("uses the ordinary immediate Default start and completes Space from a non-current Board", () => {
		const outcome = tableFn([
			{
				type: "playlist",
				playlistUid: uids.ambient,
			},
			spaceFn({
				type: "space",
				spaceUid: uids.room2,
			}),
		]);
		const config = configFn(outcome);
		config.items[uids.owner]!.production!.lines[0]!.runtimeMs = 100;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				yield* startActionLineFx({
					ownerItemId: owner.id,
				});
				const queued = yield* readRuntimeFx();
				yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const admitted = yield* resolveSpaceInstanceFx({
							spaceUid: uids.remote,
							runtime,
						});
						if (admitted === undefined) throw new Error("Expected global room");
						return [
							undefined,
							{
								...admitted.runtime,
								currentSpace: admitted.space,
							},
						] as const;
					}),
				);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: SimulationStepMs,
				});
				return {
					queued,
					after: yield* readRuntimeFx(),
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.queued.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.queued.spaces,
				spaceUid: uids.home,
			}),
		);
		expect(result.queued.currentPlaylistUid).toBeUndefined();
		expect(result.queued.jobs).toHaveLength(1);
		const room = readSpaceInstanceIdFn({
			spaces: result.after.spaces,
			spaceUid: uids.room2,
		});
		expect(result.after.currentSpace).toBe(room);
		expect(result.after.currentPlaylistUid).toBe(uids.ambient);
		expect(result.after.jobs).toHaveLength(0);
		expect(
			result.transition.events.filter((event) => event.type === "current-space:changed"),
		).toEqual([
			{
				type: "current-space:changed",
				previousSpace: readSpaceInstanceIdFn({
					spaces: result.after.spaces,
					spaceUid: uids.remote,
				}),
				currentSpace: room,
			},
		]);
	});

	it("explicit Remove completes earned Production on a full Board without return capacity", () => {
		const outcome = tableFn([
			{
				type: "playlist",
				playlistUid: uids.ambient,
			},
			{
				type: "remove",
			},
			spaceFn({
				type: "space",
				spaceUid: uids.room2,
			}),
		]);
		const config = configFn(outcome, 2);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				const blocker = yield* spawnItemFx({
					itemUid: uids.reward,
					spaceUid: uids.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				yield* startActionLineFx({
					ownerItemId: owner.id,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				return {
					...(yield* (yield* CommittedTransitionsFx).read),
					owner,
					blocker,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.runtime.items.map((item) => item.id)).toEqual([
			result.blocker.id,
		]);
		expect(result.runtime.items.map((item) => item.location)).toEqual([
			result.blocker.location,
		]);
		expect(result.runtime.jobs).toEqual([]);
		expect(result.runtime.currentPlaylistUid).toBe(uids.ambient);
		expect(result.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.runtime.spaces,
				spaceUid: uids.room2,
			}),
		);
		expect(result.events.filter((event) => event.type === "item:placed")).toHaveLength(0);
		expect(result.events.filter((event) => event.type === "job:aborted")).toEqual([]);
		expect(
			result.events.filter(
				(event) => event.type === "item:removed" && event.snapshot.id === result.owner.id,
			),
		).toHaveLength(1);
	});

	it("explicit Remove uses the exact owner while later navigation keeps its captured origin", () => {
		const outcome = tableFn([
			{
				type: "remove",
			},
			spaceFn({
				type: "space",
				spaceUid: uids.room2,
			}),
		]);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				const unrelated = yield* spawnItemFx({
					itemUid: uids.owner,
					spaceUid: uids.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				yield* settleFx(outcome, owner.id);
				expect((yield* readRuntimeFx()).items).toEqual([
					unrelated,
				]);
				return {
					...(yield* (yield* CommittedTransitionsFx).read),
					owner,
				};
			}).pipe(
				useGameFx({
					config: configFn(outcome),
				}),
			),
		);
		expect(result.runtime.items).toHaveLength(1);
		expect(result.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.runtime.spaces,
				spaceUid: uids.room2,
			}),
		);
		expect(result.events).toContainEqual({
			type: "item:disappeared",
			space: result.owner.location.space,
			itemId: result.owner.id,
			itemUid: uids.owner,
			location: result.owner.location,
		});
	});

	it("reports explicit removal while a later reset erases same-transaction Item output", () => {
		const outcome = tableFn([
			{
				type: "remove",
			},
			{
				...itemOutcome,
			},
			{
				type: "space-reset",
				spaceUid: uids.empty,
			},
		]);
		const base = configFn(outcome);
		const config = GameConfigSchema.parse({
			...base,
			spaces: [
				...base.spaces.filter(({ uid }) => uid !== uids.empty),
				{
					atmosphereUid: uids.atmosphere,
					uid: uids.empty,
					mask: [],
					title: "Empty",
					width: 3,
					height: 1,
					board: [],
				},
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				yield* settleFx(outcome, owner.id);
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.runtime.items).toHaveLength(0);
		expect(result.events.map((event) => event.type)).toContain("space:reset");
		expect(result.events.map((event) => event.type)).toContain("item:disappeared");
		expect(result.events.map((event) => event.type)).not.toContain("item:spawned");
		expect(
			result.events.some(
				(event) => event.type === "item:removed" && event.snapshot.item.uid === uids.reward,
			),
		).toBe(false);
	});

	it("does not publish a round-trip Space event or apply rejected Space outcomes", () => {
		const outcome = tableFn([
			spaceFn({
				type: "space",
				spaceUid: uids.room2,
			}),
			spaceFn({
				type: "space",
				spaceUid: uids.home,
			}),
			{
				type: "space",
				space: {
					type: "space",
					spaceUid: uids.missingRoom3,
				},
				available: uids.ownerReward,
			},
		]);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				const rejected = yield* settleFx(
					tableFn([
						{
							...spaceFn({
								type: "space",
								spaceUid: uids.missingRoom3,
							}),
							available: uids.ownerNighttime,
						},
					]),
					owner.id,
				);
				expect(rejected).toMatchObject({
					type: "success",
					effects: [],
				});
				yield* settleFx(outcome, owner.id);
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config: configFn(outcome),
				}),
			),
		);
		expect(result.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaces: result.runtime.spaces,
				spaceUid: uids.home,
			}),
		);
		expect(result.runtime.previousSpace).toBeUndefined();
		expect(result.events.filter((event) => event.type === "current-space:changed")).toEqual([]);
	});
});
