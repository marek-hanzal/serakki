import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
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
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { enqueueDefaultLineFx } from "~/line-execution/fx/enqueueDefaultLineFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { settleTerminalItemRuntimeFx } from "~/item-terminal/fx/settleTerminalItemRuntimeFx";

describe("Outcome settlement", () => {
	it("retains the complete mixed roll and owner origin while only publishing the last Space", () => {
		const outcome = tableFn([
			{
				type: "playlist",
				playlistUid: "ambient",
				...constantOutcomeConditions,
			},
			spaceFn({
				type: "space",
				spaceUid: "remote",
			}),
			{
				...itemOutcome,
				...constantOutcomeConditions,
			},
			spaceFn({
				type: "space",
				spaceUid: "room-2",
			}),
			{
				type: "playlist",
				playlistUid: "night",
				...constantOutcomeConditions,
			},
		]);
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const resolved = yield* resolveOutcomeTableFx({
					ownerItemId: "test-outcome-owner",
					origin,
					outcome,
				});
				yield* settleFx(outcome);
				const transition = yield* (yield* CommittedTransitionsFx).read;
				const repeatedOutcome = yield* settleFx(
					tableFn([
						{
							type: "playlist",
							playlistUid: "night",
							...constantOutcomeConditions,
						},
					]),
				);
				const repeated = yield* (yield* CommittedTransitionsFx).read;
				const playlistOnly = yield* settleFx(
					tableFn([
						{
							type: "playlist",
							...constantOutcomeConditions,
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
					config: configFn(outcome),
				}),
			),
		);
		expect(result.resolved.roll).toEqual([
			{
				origin,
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
				],
			},
		]);
		expect(result.transition.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
		);
		expect(result.transition.runtime.currentPlaylistUid).toBe("night");
		expect(result.repeated).toBe(result.transition);
		expect(result.repeatedOutcome.type).toBe("noop");
		expect(result.playlistOnly).toMatchObject({
			type: "success",
			effects: [],
		});
		expect(result.navigationOnly).toMatchObject({
			type: "success",
			effects: [],
		});
		expect(result.global).not.toHaveProperty("currentPlaylistUid");
		expect(result.transition.runtime.previousSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(
			result.transition.runtime.items.find((item) => item.item.uid === "reward")?.location,
		).toMatchObject({
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		});
		expect(result.transition.events).toEqual([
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
		const outcome = tableFn([
			{
				type: "playlist",
				playlistUid: "ambient",
				...constantOutcomeConditions,
			},
			spaceFn({
				type: "space",
				spaceUid: "remote",
			}),
		]);
		outcome[0].roll.push({
			type: "guaranteed",
			outcome: [
				{
					...itemOutcome,
					...constantOutcomeConditions,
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
				const first = yield* settleFx(outcome);
				const second = yield* settleFx(outcome);
				return {
					before,
					after: yield* readRuntimeFx(),
					first,
					second,
				};
			}).pipe(
				useGameFx({
					config: configFn(outcome, 1),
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
	});

	it("uses the ordinary default queue and completes Space from a non-current Board", () => {
		const outcome = tableFn([
			{
				type: "playlist",
				playlistUid: "ambient",
				...constantOutcomeConditions,
			},
			spaceFn({
				type: "space",
				spaceUid: "room-2",
			}),
		]);
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* enqueueDefaultLineFx({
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
				yield* runTickRuntimeByFx({
					elapsedMs: 100,
				});
				return {
					queued,
					after: yield* readRuntimeFx(),
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: configFn(outcome),
				}),
			),
		);
		expect(result.queued.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(result.queued.currentPlaylistUid).toBeUndefined();
		expect(result.queued.jobQueue).toHaveLength(1);
		expect(result.queued.jobs).toHaveLength(0);
		expect(result.after.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
		);
		expect(result.after.currentPlaylistUid).toBe("ambient");
		expect(result.after.jobQueue).toHaveLength(0);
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

	it("Space-only expiry still reports disappearance and uses the captured removed-owner origin", () => {
		const outcome = tableFn([
			spaceFn({
				type: "space",
				spaceUid: "room-2",
			}),
		]);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const expired = yield* settleTerminalItemRuntimeFx({
							cause: "expired",
							item: owner,
							origin,
							outcome,
							randomSeed: "expiry",
							runtime,
						});
						return [
							undefined,
							expired.runtime,
							expired.facts,
						] as const;
					}),
				);
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config: configFn(outcome),
				}),
			),
		);
		expect(result.runtime.items).toHaveLength(0);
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

	it("reports disappearance when a later template erases the expiry Item output", () => {
		const outcome = tableFn([
			{
				...itemOutcome,
				...constantOutcomeConditions,
			},
			{
				type: "space-reset",
				spaceUid: "empty",
				...constantOutcomeConditions,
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
				const owner = yield* spawnOwnerFx();
				yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const expired = yield* settleTerminalItemRuntimeFx({
							cause: "expired",
							item: owner,
							origin,
							outcome,
							randomSeed: "expiry-template",
							runtime,
						});
						return [
							undefined,
							expired.runtime,
							expired.facts,
						] as const;
					}),
				);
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
				enable: "condition:reward",
				disable: "condition:never",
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
							enable: "condition:never",
						},
					]),
				);
				expect(rejected).toMatchObject({
					type: "noop",
					effects: [],
					discarded: [],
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
