import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { InventoryTestUids as U } from "~test/space/support/inventoryTestConfig";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";
import { fixtureFn, ItemOutcomeSpaceUids as S } from "./itemOutcomeSpace.test/fixture";

it("remote output drops around the destination center while navigation and rules retain their own origins", () => {
	const { config, checkpoint } = fixtureFn();
	const owner = checkpoint.state.items[0]!;
	const blocker = checkpoint.state.items[1]!;
	config.spaces[0]!.width = 9;
	config.items[U.upgrade]!.interactions = [
		{
			uid: 304,
			on: "receive",
			selector: {
				type: "any",
			},
			dragged: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
										destination: {
											type: "space",
											spaceUid: U.home,
										},
									},
								],
							},
						],
					},
				],
			},
		},
	];
	checkpoint.state.items = checkpoint.state.items.filter(
		({ id }) => id === owner.id || id === blocker.id,
	);
	const output = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome;
	output.unshift({
		type: "space",
		space: {
			type: "space",
			spaceUid: U.room9,
		},
	});
	const remote = output.find(
		(outcome) =>
			outcome.type === "item" &&
			typeof outcome.destination === "object" &&
			outcome.destination.type === "space" &&
			outcome.destination.spaceUid === U.room,
	);
	if (remote?.type !== "item") throw new Error("Expected remote Item outcome");
	Object.assign(remote, {
		available: S.atOrigin,
	});
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* startActionLineFx({
				ownerItemId: owner.id,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
				checkpoint,
			}),
		),
	);
	expect(runtime.jobs).toEqual([]);
	expect(runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.room9,
		}),
	);
	const room = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid: U.room,
	});
	expect(
		runtime.items.filter(({ item }) => item.uid === U.token).map(({ location }) => location),
	).toEqual([
		{
			space: room,
			position: {
				x: 4,
				y: 0,
			},
		},
		{
			space: room,
			position: {
				x: 3,
				y: 0,
			},
		},
	]);
});

it("keeps the whole multi-space completion pending, persists it, and retries on the target Board", () => {
	const { config, checkpoint } = fixtureFn();
	const owner = checkpoint.state.items[0]!;
	const blocker = checkpoint.state.items[2]!;
	config.spaces[0]!.width = 4;
	config.spaces[0]!.mask = [
		{
			x: 3,
			y: 0,
		},
	];
	const output = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome;
	const positioned = output[1]!;
	if (positioned.type !== "item" || positioned.subject !== "item")
		throw new Error("Expected Item outcome");
	const { destination: _, ...spawn } = positioned;
	output[1] = {
		...spawn,
		placement: "drop",
		target: {
			type: "position",
			spaceUid: U.room,
			x: 0,
			y: 0,
		},
	};
	const first = Effect.runSync(
		Effect.gen(function* () {
			yield* startActionLineFx({
				ownerItemId: owner.id,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const blocked = yield* readRuntimeFx();
			const attempt = yield* modifyRuntimeFx((canonical) =>
				Effect.gen(function* () {
					const attempted = yield* attemptJobCompletionFx({
						jobId: blocked.jobs[0]!.id,
						runtime: blocked,
					});
					return [
						attempted,
						canonical,
						[],
					] as const;
				}),
			);
			return {
				blocked,
				attempt,
				checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
			};
		}).pipe(
			useGameFx({
				config,
				checkpoint,
			}),
		),
	);
	const saved = CheckpointSchema.parse(JSON.parse(JSON.stringify(first.checkpoint)));
	const loaded = Effect.runSync(
		Effect.gen(function* () {
			const restored = yield* readRuntimeFx();
			expect(yield* (yield* RuntimeStoreFx).readCheckpoint).toEqual(saved);
			const freed = {
				...restored,
				items: restored.items.filter(({ id }) => id !== blocker.id),
			};
			const completed = yield* modifyRuntimeFx((canonical) =>
				Effect.gen(function* () {
					const attempted = yield* attemptJobCompletionFx({
						jobId: first.blocked.jobs[0]!.id,
						runtime: freed,
					});
					return [
						attempted,
						canonical,
						[],
					] as const;
				}),
			);
			return {
				restored,
				completed,
			};
		}).pipe(
			useGameFx({
				config,
				checkpoint: saved,
			}),
		),
	);
	expect(first.attempt).toMatchObject({
		type: "blocked",
		runtime: first.blocked,
	});
	if (first.attempt.type === "blocked") expect(first.attempt.runtime).toBe(first.blocked);
	expect(first.blocked.jobs).toHaveLength(1);
	expect(first.blocked.jobs[0]!.remainingMs).toBe(0);
	expect(first.blocked.items.map(({ id }) => id)).toEqual(
		checkpoint.state.items.map(({ id }) => id),
	);
	expect(loaded.restored.jobs).toEqual(first.blocked.jobs);
	expect(loaded.completed.type).toBe("completed");
	if (loaded.completed.type !== "completed") throw new Error("Expected completed Job");
	const runtime = loaded.completed.runtime;
	expect(runtime.jobs).toEqual([]);
	expect(runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.home,
		}),
	);
	expect(runtime.previousSpace).toBeUndefined();
	const room = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid: U.room,
	});
	expect(
		runtime.items.filter(({ item }) => item.uid === U.token).map(({ location }) => location),
	).toEqual([
		{
			space: room,
			position: {
				x: 1,
				y: 0,
			},
		},
		{
			space: room,
			position: {
				x: 2,
				y: 0,
			},
		},
	]);
	expect(
		runtime.items.find(
			({ id, item }) =>
				item.uid === U.upgrade &&
				!checkpoint.state.items.some((original) => original.id === id),
		)?.location,
	).toEqual({
		space: readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.home,
		}),
		position: {
			x: 1,
			y: 0,
		},
	});
});

it("places random output on the addressed Board after navigation while rules keep the owner origin", () => {
	const { config, checkpoint } = fixtureFn();
	const owner = checkpoint.state.items[0]!;
	checkpoint.state.items = checkpoint.state.items.filter(({ id }) => id === owner.id);
	const output = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome;
	output.shift();
	const remote = output[0]!;
	if (remote.type !== "item") throw new Error("Expected Item outcome");
	remote.placement = "random";
	Object.assign(remote, {
		available: S.atOrigin,
	});
	output.unshift({
		type: "space",
		space: {
			type: "space",
			spaceUid: U.room9,
		},
	});
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* startActionLineFx({
				ownerItemId: owner.id,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
				checkpoint,
			}),
		),
	);
	expect(runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.room9,
		}),
	);
	expect(runtime.jobs).toEqual([]);
	const tokens = runtime.items.filter(({ item }) => item.uid === U.token);
	expect(tokens).toHaveLength(2);
	for (const { location } of tokens) {
		expect(location).toMatchObject({
			space: readSpaceInstanceIdFn({
				spaces: runtime.spaces,
				spaceUid: U.room,
			}),
		});
		expect(location.position.x).toBeGreaterThanOrEqual(0);
		expect(location.position.x).toBeLessThan(3);
		expect(location.position.y).toBe(0);
	}
});
