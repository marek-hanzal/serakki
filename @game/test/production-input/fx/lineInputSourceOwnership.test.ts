import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
const U = {
	worker: 11,
	upgrade: 12,
	fuel: 13,
	home: 21,
	atmosphere: 31,
	hero: 41,
	workerRun: 101,
	workerFuel: 102,
	upgradeLine: 103,
} as const;
const definitions = [
	{
		uid: U.worker,
		title: "producer:worker",
	},
	{
		uid: U.upgrade,
		title: "item:upgrade",
	},
	{
		uid: U.fuel,
		title: "item:fuel",
	},
];
const baseItem = (uid: number, title: string) => ({
	...timeConditions({
		daytime: 1000 + uid * 10,
		daytimeRuleSet: 1001 + uid * 10,
		nighttime: 1002 + uid * 10,
		nighttimeRuleSet: 1003 + uid * 10,
	}),
	uid,
	title,
	description: title,
	ui: "production" as const,
	trigger: "open",
	artwork: {
		scale: 0.8,
		materialUid: uid + 40,
	},
});
const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: definitions.map(({ uid, title }) =>
		createTestMaterial(uid + 40, uid + 50, `artwork:${title}`),
	),
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: U.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: U.hero,
	},
	meta: {
		id: "game:line-input-source-ownership",
		title: "Line input source ownership",
		defaultSpaceSize: {
			width: 5,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: {
		[U.worker]: {
			...baseItem(U.worker, "producer:worker"),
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
		[U.upgrade]: {
			...baseItem(U.upgrade, "item:upgrade"),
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
		[U.fuel]: baseItem(U.fuel, "item:fuel"),
	},
	spaces: [
		{
			uid: U.home,
			title: "home",
			width: 5,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [],
		},
	],
});

it("consumes a paid producer atomically and never refunds or completes its aborted work after hydration", async () => {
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
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(current);
				const initial = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					initial.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const start = initial.readCheckpointFn();
				const worker = start.state.items.find(({ itemUid }) => itemUid === U.worker);
				const upgrade = start.state.items.find(({ itemUid }) => itemUid === U.upgrade);
				if (worker === undefined || upgrade === undefined)
					throw new Error("Input owners are absent.");
				expect(
					initial.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: worker.id,
							productionUid: U.workerFuel,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					initial.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const paid = initial.readCheckpointFn();
				const sourceJob = paid.state.jobs[0];
				if (sourceJob === undefined) throw new Error("Paid producer has no Job.");
				expect(paid.state.items.some(({ itemUid }) => itemUid === U.fuel)).toBe(false);
				const consumed = initial.commandFn({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: upgrade.id,
						productionUid: U.upgradeLine,
					},
				});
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
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 10,
						},
					}).outcome.kind,
				).toBe("ok");
				const later = restored.readCheckpointFn();
				expect(later.state.jobs).toEqual([]);
				expect(later.state.items.map(({ id }) => id)).toEqual([
					upgrade.id,
				]);
				expect(paid.state.jobs).toEqual([
					sourceJob,
				]);
			}),
		),
	);
});
it("rejects a new start after the source was consumed by an earlier atomic start", async () => {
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
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(current),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const worker = initial.state.items.find(({ itemUid }) => itemUid === U.worker);
				const upgrade = initial.state.items.find(({ itemUid }) => itemUid === U.upgrade);
				if (worker === undefined || upgrade === undefined)
					throw new Error("Input owners are absent.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: upgrade.id,
							productionUid: U.upgradeLine,
						},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: worker.id,
							productionUid: U.workerRun,
						},
					}).outcome,
				).toMatchObject({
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
		),
	);
});
