import { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";

import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	origin,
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
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

const counterChangeFn = (delta: number): CounterOutcomeSchema.Type => ({
	type: "counter",
	counterUid: "charge",
	delta,
});
const ownerCounters = [
	{
		uid: "charge",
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
				playlistUid: "ambient",
			},
			spaceFn({
				type: "space",
				spaceUid: "remote",
			}),
			{
				...itemOutcome,
			},
			spaceFn({
				type: "space",
				spaceUid: "room-2",
			}),
			{
				type: "playlist",
				playlistUid: "night",
			},
			counterChangeFn(5),
			counterChangeFn(-10.25),
			counterChangeFn(0.1),
			counterChangeFn(0.2),
		]);
		const config = configFn(outcome, 3, ownerCounters);

		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const before = yield* readRuntimeFx();
				const original = structuredClone(before);
				Object.freeze(before.items);
				const resolved = yield* resolveOutcomeTableFx({
					definitions: config.items.owner,
					ownerItemId: "owner-live",
					origin,
					outcome,
				});
				let identity = 0;
				const settled = yield* settleFx(outcome).pipe(
					Effect.provideService(
						RuntimeIdentityFx,
						Effect.sync(() => `settlement:${++identity}`),
					),
				);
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
								itemId: "owner-live",
								itemUid: "owner",
								counterUid: "charge",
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
				// The earlier birth takes an ID and revision; each effective Counter keeps its own revision.
				expect(settled.runtime.items.find(({ id }) => id === "owner-live")?.revision).toBe(
					"revision:settlement:6",
				);
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const repeatedOutcome = yield* settleFx(
					tableFn([
						{
							type: "playlist",
							playlistUid: "night",
						},
					]),
				);
				const repeated = yield* (yield* CommittedTransitionsFx).read;
				const playlistOnly = yield* settleFx(
					tableFn([
						{
							type: "playlist",
							playlistUid: "quiet",
						},
					]),
				);
				const navigationOnly = yield* settleFx(
					tableFn([
						spaceFn({
							type: "space",
							spaceUid: "remote",
						}),
					]),
				);
				return {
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
			origin,
			placementOrigin: origin,
			outcome: [
				{
					type: "playlist",
					playlistUid: "ambient",
				},
				{
					type: "space",
					space: readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
					spaceUid: "remote",
				},
				{
					type: "item",
					itemUid: "reward",
					quantity: 1,
					placement: "drop",
					destination: undefined,
					target: undefined,
				},
				{
					type: "space",
					space: readSpaceInstanceIdFn({
						spaceUid: "room-2",
					}),
					spaceUid: "room-2",
				},
				{
					type: "playlist",
					playlistUid: "night",
				},
				...[
					5,
					-10.25,
					0.1,
					0.2,
				].map((delta) => ({
					type: "counter",
					counterUid: "charge",
					delta,
					itemId: "owner-live",
					itemUid: "owner",
				})),
			],
		});
		expect(result.transition.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
		);
		expect(result.transition.runtime.currentPlaylistUid).toBe("night");
		expect(
			result.transition.runtime.items.find((item) => item.id === "owner-live")?.counters,
		).toEqual({
			charge: {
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
		expect(result.global.currentPlaylistUid).toBe("quiet");
		expect(result.transition.runtime.previousSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(
			result.transition.runtime.items.find((item) => item.item.uid === "reward")?.location,
		).toMatchObject({
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		});
		expect(
			result.transition.events.filter((event) => event.type === "current-space:changed"),
		).toEqual([
			{
				type: "current-space:changed",
				previousSpace: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				currentSpace: readSpaceInstanceIdFn({
					spaceUid: "room-2",
				}),
			},
		]);
	});

	it("rolls navigation back with failed item placement, including repeated retries", () => {
		const first = tableFn([
			counterChangeFn(5),
			counterChangeFn(-10.25),
			{
				type: "playlist",
				playlistUid: "ambient",
			},
			spaceFn({
				type: "space",
				spaceUid: "remote",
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
					spaceUid: "room-2",
				}),
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const before = yield* readRuntimeFx();
				const beforeTransition = yield* (yield* CommittedTransitionsFx).read;
				const first = yield* settleFx(outcome);
				const second = yield* settleFx(outcome);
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
				playlistUid: "ambient",
			},
			spaceFn({
				type: "space",
				spaceUid: "room-2",
			}),
		]);
		const config = configFn(outcome);

		config.items.owner.production!.lines[0]!.runtimeMs = 100;
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* startActionLineFx({
					ownerItemId: "owner-live",
				});
				const queued = yield* readRuntimeFx();
				yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const admitted = yield* resolveSpaceInstanceFx({
							spaceUid: "remote",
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
					elapsedMs: BackgroundSimulationWindowMs,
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
				spaceUid: "home",
			}),
		);
		expect(result.queued.currentPlaylistUid).toBeUndefined();

		expect(result.queued.jobs).toHaveLength(1);
		expect(result.after.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
		);
		expect(result.after.currentPlaylistUid).toBe("ambient");

		expect(result.after.jobs).toHaveLength(0);
		expect(
			result.transition.events.filter((event) => event.type === "current-space:changed"),
		).toEqual([
			{
				type: "current-space:changed",
				previousSpace: readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
				currentSpace: readSpaceInstanceIdFn({
					spaceUid: "room-2",
				}),
			},
		]);
	});

	it("explicit Remove completes earned Production on a full Board without return capacity", () => {
		const outcome = tableFn([
			{
				type: "playlist",
				playlistUid: "ambient",
			},
			{
				type: "remove",
			},
			spaceFn({
				type: "space",
				spaceUid: "room-2",
			}),
		]);
		const config = configFn(outcome, 2);

		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* spawnItemFx({
					id: "blocker",
					itemUid: "reward",
					location: {
						...origin,
						position: {
							x: 1,
							y: 0,
						},
					},
				});
				yield* startActionLineFx({
					ownerItemId: "owner-live",
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const transitions = yield* CommittedTransitionsFx;
				return yield* transitions.read;
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.runtime.items.map((item) => item.id).sort()).toEqual([
			"blocker",
		]);
		expect(result.runtime.items.map((item) => item.location)).toEqual([
			{
				...origin,
				position: {
					x: 1,
					y: 0,
				},
			},
		]);
		expect(result.runtime.jobs).toEqual([]);

		expect(result.runtime.currentPlaylistUid).toBe("ambient");
		expect(result.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
		);
		expect(result.events.filter((event) => event.type === "item:placed")).toHaveLength(0);
		expect(result.events.filter((event) => event.type === "job:aborted")).toEqual([]);
		expect(
			result.events.filter(
				(event) => event.type === "item:removed" && event.snapshot.id === "owner-live",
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
				spaceUid: "room-2",
			}),
		]);
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const unrelated = yield* spawnItemFx({
					id: "same-definition",
					itemUid: "owner",
					location: {
						...origin,
						position: {
							x: 1,
							y: 0,
						},
					},
				});
				yield* settleFx(outcome);
				expect((yield* readRuntimeFx()).items).toEqual([
					unrelated,
				]);
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config: configFn(outcome),
				}),
			),
		);
		expect(result.runtime.items).toHaveLength(1);
		expect(result.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
		);
		expect(result.events).toContainEqual({
			type: "item:disappeared",
			space: origin.space,
			itemId: "owner-live",
			itemUid: "owner",
			location: origin,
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
				spaceUid: "empty",
			},
		]);
		const config = {
			...configFn(outcome),
			spaces: [
				...configFn(outcome).spaces.filter(
					(space) =>
						![
							"empty",
						].includes(space.uid),
				),
				{
					atmosphereUid: "atmosphere:default",
					uid: "empty",
					mask: [],
					title: "Empty",
					width: 3,
					height: 1,
					board: [],
				},
			],
		};
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* settleFx(outcome);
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
				(event) => event.type === "item:removed" && event.snapshot.item.uid === "reward",
			),
		).toBe(false);
	});

	it("does not publish a round-trip Space event or apply rejected Space outcomes", () => {
		const outcome = tableFn([
			spaceFn({
				type: "space",
				spaceUid: "room-2",
			}),
			spaceFn({
				type: "space",
				spaceUid: "home",
			}),
			{
				type: "space",
				space: {
					type: "space",
					spaceUid: "room-3",
				},
				available: "condition:reward",
			},
		]);
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const rejected = yield* settleFx(
					tableFn([
						{
							...spaceFn({
								type: "space",
								spaceUid: "room-3",
							}),
							available: "condition:nighttime",
						},
					]),
				);
				expect(rejected).toMatchObject({
					type: "success",
					effects: [],
				});
				yield* settleFx(outcome);
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config: configFn(outcome),
				}),
			),
		);
		expect(result.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(result.runtime.previousSpace).toBeUndefined();
		expect(result.events.filter((event) => event.type === "current-space:changed")).toEqual([]);
	});
});
