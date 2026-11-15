import { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";

import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import {
	itemOutcome,
	tableFn,
	spaceFn,
	configFn,
	spawnOwnerFx,
	settleFx,
	SettlementTestUids as U,
} from "./OutcomeSettlement.test/fixture";

const previous = tableFn([
	spaceFn("previous"),
]);

describe("Previous Space", () => {
	it("starts without history and skips unavailable navigation while settling other outcomes", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				const owner = yield* spawnOwnerFx();
				const before = yield* (yield* CommittedTransitionsFx).read;
				yield* settleFx(previous, owner.id);
				const unchanged = yield* (yield* CommittedTransitionsFx).read;
				yield* settleFx(
					tableFn([
						spaceFn({
							type: "space",
							spaceUid: U.room4,
						}),
						spaceFn("previous"),
						{
							...itemOutcome,
						},
					]),
					owner.id,
				);
				return {
					owner,
					before,
					unchanged,
					after: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: configFn(previous),
				}),
			),
		);
		expect(result.before.runtime.previousSpace).toBeUndefined();
		expect(result.unchanged).toBe(result.before);
		expect(result.after).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: result.after.spaces,
				spaceUid: U.room4,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: result.after.spaces,
				spaceUid: U.home,
			}),
		});
		expect(result.after.items.map(({ item }) => item.uid)).toEqual([
			U.owner,
			U.reward,
		]);
		expect(result.after.items.find(({ id }) => id === result.owner.id)).toEqual(result.owner);
	});

	it("toggles A → B → A and keeps the return destination through save and a fresh loaded session", () => {
		const config = configFn(previous);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				yield* settleFx(
					tableFn([
						spaceFn({
							type: "space",
							spaceUid: U.room7,
						}),
					]),
					owner.id,
				);
				const b = yield* readRuntimeFx();
				yield* settleFx(previous, owner.id);
				return {
					owner,
					b,
					a: yield* readRuntimeFx(),
					checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.b).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: result.b.spaces,
				spaceUid: U.room7,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: result.b.spaces,
				spaceUid: U.home,
			}),
		});
		expect(result.a).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: result.a.spaces,
				spaceUid: U.home,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: result.a.spaces,
				spaceUid: U.room7,
			}),
		});
		const saved = CheckpointSchema.parse(JSON.parse(JSON.stringify(result.checkpoint)));
		const loaded = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* readRuntimeFx();
				const owner = before.items.find(({ id }) => id === result.owner.id);
				if (owner === undefined) return yield* Effect.die("Expected the restored actor.");
				const checkpoint = yield* (yield* RuntimeStoreFx).readCheckpoint;
				yield* settleFx(previous, owner.id);
				return {
					checkpoint,
					before,
					after: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint: saved,
				}),
			),
		);
		expect(loaded.checkpoint).toEqual(saved);
		expect(loaded.before).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: loaded.before.spaces,
				spaceUid: U.home,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: loaded.before.spaces,
				spaceUid: U.room7,
			}),
		});
		expect(loaded.after).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: loaded.after.spaces,
				spaceUid: U.room7,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: loaded.after.spaces,
				spaceUid: U.home,
			}),
		});
	});

	it("uses committed history throughout mixed rolls and records only their final transition", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				yield* settleFx(
					tableFn([
						spaceFn({
							type: "space",
							spaceUid: U.room7,
						}),
					]),
					owner.id,
				);
				const first = tableFn([
					spaceFn({
						type: "space",
						spaceUid: U.room9,
					}),
					spaceFn("previous"),
				]);
				const mixed = OutcomeRollsSchema.parse({
					type: "roll",
					roll: readOutcomeRollsFn(first),
				});
				mixed.roll.push({
					chance: 1,
					outcome: [
						spaceFn("previous"),
					],
				});
				yield* settleFx(mixed, owner.id);
				const returned = yield* (yield* CommittedTransitionsFx).read;
				yield* settleFx(
					tableFn([
						spaceFn({
							type: "space",
							spaceUid: U.home,
						}),
					]),
					owner.id,
				);
				const same = yield* readRuntimeFx();
				yield* settleFx(
					tableFn([
						spaceFn("previous"),
						spaceFn({
							type: "space",
							spaceUid: U.home,
						}),
					]),
					owner.id,
				);
				return {
					returned,
					same,
					roundTrip: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: configFn(previous),
				}),
			),
		);
		expect(result.returned.runtime).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: result.returned.runtime.spaces,
				spaceUid: U.home,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: result.returned.runtime.spaces,
				spaceUid: U.room7,
			}),
		});
		expect(
			result.returned.events.filter((event) => event.type === "current-space:changed"),
		).toEqual([
			{
				type: "current-space:changed",
				previousSpace: readSpaceInstanceIdFn({
					spaces: result.returned.runtime.spaces,
					spaceUid: U.room7,
				}),
				currentSpace: readSpaceInstanceIdFn({
					spaces: result.returned.runtime.spaces,
					spaceUid: U.home,
				}),
			},
		]);
		expect(result.same).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: result.same.spaces,
				spaceUid: U.home,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: result.same.spaces,
				spaceUid: U.room7,
			}),
		});
		expect(result.roundTrip.runtime).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: result.roundTrip.runtime.spaces,
				spaceUid: U.home,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: result.roundTrip.runtime.spaces,
				spaceUid: U.room7,
			}),
		});
		expect(result.roundTrip.events).toEqual([]);
	});

	it("resolves the return at job completion, after navigation changed since the job started", () => {
		const config = configFn(previous);
		config.items[U.owner]!.production!.lines[0]!.runtimeMs = 300;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				yield* startActionLineFx({
					ownerItemId: owner.id,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const started = yield* readRuntimeFx();
				yield* settleFx(
					tableFn([
						spaceFn({
							type: "space",
							spaceUid: U.room2,
						}),
					]),
					owner.id,
				);
				yield* settleFx(
					tableFn([
						spaceFn({
							type: "space",
							spaceUid: U.room4,
						}),
					]),
					owner.id,
				);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 3 * SimulationStepMs,
				});
				return {
					started,
					completed: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.started.jobs).toHaveLength(1);
		expect(result.started.previousSpace).toBeUndefined();
		expect(result.completed.jobs).toHaveLength(0);
		expect(result.completed).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: result.completed.spaces,
				spaceUid: U.room2,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: result.completed.spaces,
				spaceUid: U.room4,
			}),
		});
	});

	it("preserves existing history and publishes nothing when a later placement rolls the return back", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx();
				yield* settleFx(
					tableFn([
						spaceFn({
							type: "space",
							spaceUid: U.room7,
						}),
					]),
					owner.id,
				);
				const before = yield* (yield* CommittedTransitionsFx).read;
				const rejected = yield* settleFx(
					tableFn([
						spaceFn("previous"),
						{
							...itemOutcome,
						},
					]),
					owner.id,
				);
				return {
					before,
					rejected,
					after: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: configFn(previous, 1),
				}),
			),
		);
		expect(result.rejected).toMatchObject({
			type: "block",
			error: {
				_tag: "PlacementUnavailableError",
			},
		});
		expect(result.after).toBe(result.before);
		expect(result.after.runtime).toMatchObject({
			currentSpace: readSpaceInstanceIdFn({
				spaces: result.after.runtime.spaces,
				spaceUid: U.room7,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: result.after.runtime.spaces,
				spaceUid: U.home,
			}),
		});
	});
});
