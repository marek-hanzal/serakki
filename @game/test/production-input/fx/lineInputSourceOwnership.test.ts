import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
const U = {
	worker: 11,
	upgrade: 12,
	fuel: 13,
	home: 21,
	workerRun: 101,
	workerFuel: 102,
	upgradeLine: 103,
} as const;
const config = createTestConfigFn({
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: [
		{
			uid: U.worker,
			ui: "production",
			production: {
				lines: [
					{
						uid: U.workerRun,
						title: "Run",
						description: "Run without material.",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1000,
						ui: "default",
					},
					{
						uid: U.workerFuel,
						title: "Fuel",
						description: "Spend fuel before producing new fuel.",
						outcome: {
							type: "sequence",
							outcome: [
								{
									type: "item",
									subject: "item",
									itemUid: U.fuel,
									placement: "drop",
									quantity: {
										min: 2,
										max: 2,
									},
								},
							],
						},
						input: [
							{
								type: "materials",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: U.fuel,
									},
								},
								quantity: 1,
							},
						],
						runtimeMs: 1000,
						ui: "default",
					},
				],
			},
		},
		{
			uid: U.upgrade,
			ui: "production",
			production: {
				lines: [
					{
						uid: U.upgradeLine,
						title: "Construct",
						description: "Consume one worker and its work.",
						input: [
							{
								type: "materials",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: U.worker,
									},
								},
								quantity: 1,
							},
						],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1000,
						ui: "default",
					},
				],
			},
		},
		{
			uid: U.fuel,
		},
	],
	spaces: [
		{
			uid: U.home,
			width: 5,
			height: 2,
		},
	],
});

it.effect(
	"consumes a paid producer atomically and never refunds or completes its aborted work after hydration",
	() =>
		Effect.gen(function* () {
			const current = structuredClone(config);
			current.spaces[0].board = [
				{
					itemUid: U.worker,
					x: 0,
					y: 0,
				},
				{
					itemUid: U.upgrade,
					x: 3,
					y: 0,
				},
				{
					itemUid: U.fuel,
					x: 1,
					y: 0,
				},
			];
			const prepared = prepareGameConfigFn(current);
			const initial = yield* createStartedEngineFixtureFx({
				config: prepared,
			});
			const start = initial.readCheckpointFn();
			const worker = start.state.items.find(({ itemUid }) => itemUid === U.worker);
			const upgrade = start.state.items.find(({ itemUid }) => itemUid === U.upgrade);
			if (worker === undefined || upgrade === undefined)
				throw new Error("Input owners are absent.");
			initial.resultFn(initial.startLineFn(worker.id, U.workerFuel));
			initial.resultFn(initial.advanceFn());
			const paid = initial.readCheckpointFn();
			const sourceJob = paid.state.jobs[0];
			if (sourceJob === undefined) throw new Error("Paid producer has no Job.");
			expect(paid.state.items.some(({ itemUid }) => itemUid === U.fuel)).toBe(false);
			const consumed = initial.startLineFn(upgrade.id, U.upgradeLine);
			expect(consumed.outcome.kind).toBe("ok");
			expect(consumed.events).toContainEqual(
				expect.objectContaining({
					type: "job:aborted",
					jobId: sourceJob.id,
					ownerItemId: worker.id,
					reason: "owner-removed",
				}),
			);
			expect(consumed.events).toContainEqual(
				expect.objectContaining({
					type: "item:removed",
					snapshot: expect.objectContaining({
						id: worker.id,
					}),
				}),
			);
			const checkpoint = initial.readCheckpointFn();
			expect(checkpoint.state.items.map(({ id }) => id)).toEqual([
				upgrade.id,
			]);
			expect(checkpoint.state.jobs).toMatchObject([
				{
					ownerItemId: upgrade.id,
					productionUid: U.upgradeLine,
				},
			]);
			const restored = yield* createEngineFixtureFx({
				config: prepared,
				initial: {
					kind: "restore",
					checkpoint,
				},
			});
			expect(restored.readCheckpointFn()).toEqual(checkpoint);
			restored.resultFn(restored.advanceFn(10));
			const later = restored.readCheckpointFn();
			expect(later.state.jobs).toEqual([]);
			expect(later.state.items.map(({ id }) => id)).toEqual([
				upgrade.id,
			]);
			expect(paid.state.jobs).toEqual([
				sourceJob,
			]);
		}),
);
it.effect("rejects a new start after the source was consumed by an earlier atomic start", () =>
	Effect.gen(function* () {
		const current = structuredClone(config);
		current.spaces[0].board = [
			{
				itemUid: U.worker,
				x: 0,
				y: 0,
			},
			{
				itemUid: U.upgrade,
				x: 3,
				y: 0,
			},
		];
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(current),
		});
		const initial = engine.readCheckpointFn();
		const worker = initial.state.items.find(({ itemUid }) => itemUid === U.worker);
		const upgrade = initial.state.items.find(({ itemUid }) => itemUid === U.upgrade);
		if (worker === undefined || upgrade === undefined)
			throw new Error("Input owners are absent.");
		engine.resultFn(engine.startLineFn(upgrade.id, U.upgradeLine));
		const before = engine.readCheckpointFn();
		expect(engine.startLineFn(worker.id, U.workerRun).outcome).toMatchObject({
			kind: "error",
			error: [
				EngineErrorCode.ItemNotFoundError,
				[
					Skb3.FailureField.itemId,
					worker.id,
				],
			],
		});
		expect(engine.readCheckpointFn()).toEqual(before);
	}),
);
