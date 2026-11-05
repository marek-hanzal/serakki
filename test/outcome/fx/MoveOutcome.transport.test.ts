import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import {
	createConfigFn,
	spawnFx,
	validateFx,
	readFx,
	saveFx,
	applyFx,
} from "./MoveOutcome.transport.test/fixture";

it("autonomous transport uses the actual destination center independently of the viewed Space", () => {
	const config = createConfigFn(
		{
			type: "space",
			spaceUid: "remote",
		},
		9,
	);
	config.items.reward.interactions = [
		{
			uid: "interaction:d4fb1bfd81219f79ece313a8",
			on: "receive" as const,
			selector: {
				type: "any",
			},
			dragged: [
				{
					lineUid: "interaction-line:d4fb1bfd81219f79ece313a8:dragged",
					weight: 1,
				},
			],
		},
	];
	config.items.reward.lines.push({
		uid: "interaction-line:d4fb1bfd81219f79ece313a8:dragged",
		title: "dragged Apply/Receive",
		enable: "condition:always",
		disable: "condition:never",
		input: [],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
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
										spaceUid: "initial",
									},
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("moving", "owner", 0);
			yield* spawnFx("receiver", "portal", 1);
			yield* spawnFx(
				"return",
				"reward",
				0,
				readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
			);
			yield* applyFx;
			return yield* readFx;
		}).pipe(
			useGameFx({
				config,
				state: {
					cheats: {
						enabled: false,
						everEnabled: false,
						speedUpGameplay: false,
					},
					time: 720,
					currentSpace: readSpaceInstanceIdFn({
						spaceUid: "room-9",
					}),
					spaceUidByInstance: {
						[readSpaceInstanceIdFn({
							spaceUid: "initial",
						})]: "initial",
						[readSpaceInstanceIdFn({
							spaceUid: "room-9",
						})]: "room-9",
					},
					items: [],
					jobs: [],
					jobQueue: [],
				},
			}),
		),
	);
	expect(result.runtime.items.find(({ id }) => id === "moving")?.location).toEqual({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "remote",
		}),
		position: {
			x: 4,
			y: 0,
		},
	});
	expect(result.runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room-9",
		}),
	);
	expect(result.runtime.previousSpace).toBeUndefined();
});

it("keeps a ready Job waiting when its only receiver destination is full", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			yield* spawnFx("moving", "owner", 0);
			yield* spawnFx("receiver", "portal", 1);
			for (const x of [
				0,
				1,
			])
				yield* spawnFx(
					`blocker-${x}`,
					"reward",
					x,
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
				);
			yield* enqueueLineFx({
				ownerItemId: "moving",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "run",
				}),
			});
			const before = yield* readFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			return {
				before,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						type: "space",
						spaceUid: "remote",
					},
					2,
				),
			}),
			Random.withSeed("only-full-portal"),
		),
	);
	expect(result.before.runtime.jobQueue).toHaveLength(1);
	expect(result.after.runtime.jobs).toMatchObject([
		{
			ownerItemId: "moving",
			remainingMs: 0,
		},
	]);
	expect(result.after.runtime.jobQueue).toEqual([]);
	expect(result.after.runtime.items).toEqual(result.before.runtime.items);
	expect(result.saved.items.find((item) => item.id === "moving")?.location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "initial",
		}),
		position: {
			x: 0,
			y: 0,
		},
	});
	expect(result.after.events.filter((event) => event.type === "job:completed")).toHaveLength(0);
	expect(
		result.after.events.some(
			(event) => event.type === "item:moved" || event.type === "item:interacted",
		),
	).toBe(false);
});
it("rejects the chosen full receiver without trying the neighboring empty cell", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			yield* spawnFx("moving", "owner", 1);
			yield* spawnFx("receiver", "portal", 0);
			for (const x of [
				0,
				1,
				2,
			])
				yield* spawnFx(
					`blocker-${x}`,
					"reward",
					x,
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
				);
			const before = yield* readFx;
			const attempt = yield* Effect.result(applyFx);
			expect(attempt).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "DropDestinationUnavailableError",
				},
			});
			return {
				before,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(),
			}),
			Effect.provideServiceEffect(
				Random.Random,
				makeFixedRandomFx([
					0,
				]),
			),
		),
	);
	expect(result.saved.items.find((item) => item.id === "moving")?.location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "initial",
		}),
		position: {
			x: 1,
			y: 0,
		},
	});
	expect(result.after.runtime.items.find((item) => item.id === "receiver")).toBe(
		result.before.runtime.items.find((item) => item.id === "receiver"),
	);
	expect(result.after.events).toEqual([]);
});
it("abandons provisional Inventory initialization when its template leaves no transport cell", () => {
	const config = createConfigFn({
		type: "inventory",
		spaceUid: "room",
	});
	config.spaces.find(({ uid }) => uid === "room")!.board = [
		{
			itemUid: "reward",
			x: 0,
			y: 0,
		},
		{
			itemUid: "reward",
			x: 1,
			y: 0,
		},
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			yield* spawnFx("moving", "owner", 1);
			yield* spawnFx("receiver", "portal", 0);
			const before = yield* readFx;
			const attempt = yield* Effect.result(applyFx);
			expect(attempt).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "DropDestinationUnavailableError",
				},
			});
			return {
				before,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config,
			}),
			Effect.provideServiceEffect(
				Random.Random,
				makeFixedRandomFx([
					0,
				]),
			),
		),
	);
	expect(result.saved.items).toHaveLength(2);
	expect(result.saved.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "initial",
		})]: "initial",
	});
	expect(result.after.runtime.items.find((item) => item.id === "receiver")).toBe(
		result.before.runtime.items.find((item) => item.id === "receiver"),
	);
	expect(result.saved.items.find((item) => item.id === "moving")?.location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "initial",
		}),
		position: {
			x: 1,
			y: 0,
		},
	});
	expect(result.after.events).toEqual([]);
});
