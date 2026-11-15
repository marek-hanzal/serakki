import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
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
const prepareFx = Effect.fn("prepareInputOwnershipTestFx")(function* (withFuel = false) {
	const worker = yield* spawnItemFx({
		itemUid: U.worker,
		spaceUid: U.home,
		position: {
			x: 0,
			y: 0,
		},
	});
	const upgrade = yield* spawnItemFx({
		itemUid: U.upgrade,
		spaceUid: U.home,
		position: {
			x: 3,
			y: 0,
		},
	});
	const fuel = withFuel
		? yield* spawnItemFx({
				itemUid: U.fuel,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			})
		: undefined;
	return {
		worker,
		upgrade,
		fuel,
	};
});
describe("line input source ownership", () => {
	it("consumes a paid producer atomically and never refunds or completes its aborted work after hydration", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const { worker, upgrade, fuel } = yield* prepareFx(true);
				if (fuel === undefined) throw new Error("Expected fuel fixture.");
				const sourceJob = yield* startProductionLineFx({
					ownerItemId: worker.id,
					productionUid: U.workerFuel,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const before = yield* readRuntimeFx();
				expect(before.items.some(({ id }) => id === fuel.id)).toBe(false);
				const run = yield* resolveLineRunFx({
					runtime: before,
					ownerItemId: upgrade.id,
					productionUid: U.upgradeLine,
				});
				expect(run.ready).toBe(true);
				expect(run.plan?.input).toEqual([
					{
						item: [
							{
								itemId: worker.id,
							},
						],
					},
				]);
				expect(yield* readRuntimeFx()).toBe(before);
				const store = yield* RuntimeStoreFx;
				const beforeRejected = yield* store.readCheckpoint;
				const rejected = yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const candidate = yield* startLineRuntimeFx({
							runtime,
							ownerItemId: upgrade.id,
							productionUid: U.upgradeLine,
						});
						expect(candidate.runtime.items.some(({ id }) => id === worker.id)).toBe(
							false,
						);
						expect(candidate.runtime.jobs.some(({ id }) => id === sourceJob.id)).toBe(
							false,
						);
						return yield* Effect.fail("rejected-consumption");
					}),
				).pipe(Effect.result);
				expect(Result.isFailure(rejected)).toBe(true);
				expect(yield* readRuntimeFx()).toBe(before);
				const afterRejected = yield* store.readCheckpoint;
				expect(afterRejected.state).toEqual(beforeRejected.state);
				expect(afterRejected.sequence).toBe(beforeRejected.sequence);
				expect(afterRejected.random).toEqual(beforeRejected.random);
				expect(afterRejected.identityCursor).toBeGreaterThan(beforeRejected.identityCursor);
				const consumed = yield* modifyRuntimeFx((runtime) =>
					startLineRuntimeFx({
						runtime,
						ownerItemId: upgrade.id,
						productionUid: U.upgradeLine,
					}).pipe(
						Effect.map(
							(started) =>
								[
									started,
									started.runtime,
									started.facts,
								] as const,
						),
					),
				);
				expect(consumed.job.id).toBeGreaterThan(afterRejected.identityCursor);
				expect(consumed.runtime.jobs).toEqual([
					consumed.job,
				]);
				expect(consumed.facts).toContainEqual({
					type: "job:aborted",
					space: before.currentSpace,
					jobId: sourceJob.id,
					ownerItemId: worker.id,
					itemUid: U.worker,
					productionUid: U.workerFuel,
					reason: "owner-removed",
				});
				expect(consumed.facts).toContainEqual({
					type: "item:removed",
					snapshot: before.items.find(({ id }) => id === worker.id),
				});
				const checkpoint = CheckpointSchema.parse(
					JSON.parse(JSON.stringify(yield* store.readCheckpoint)),
				);
				const hydrated = yield* fromStateFx({
					state: checkpoint.state,
				});
				expect({
					...checkpoint,
					state: fromRuntimeFn({
						runtime: hydrated,
					}),
				}).toEqual(checkpoint);
				expect(yield* store.readCheckpoint).toEqual(checkpoint);
				yield* modifyRuntimeFx(() =>
					Effect.succeed([
						undefined,
						hydrated,
					] as const),
				);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1000,
				});
				const later = yield* readRuntimeFx();
				expect(later.jobs).toEqual([]);
				expect(later.items.map(({ id }) => id)).toEqual([
					upgrade.id,
				]);
				expect(
					(yield* checkRuntimeFx({
						runtime: later,
					})).issues,
				).toEqual([]);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});
	it("rejects a new start after the source was consumed by an earlier atomic start", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const { worker, upgrade } = yield* prepareFx();
				const { runtime: consumed } = yield* startLineRuntimeFx({
					runtime: yield* readRuntimeFx(),
					ownerItemId: upgrade.id,
					productionUid: U.upgradeLine,
				});
				yield* modifyRuntimeFx(() =>
					Effect.succeed([
						undefined,
						consumed,
					] as const),
				);
				const beforeStart = yield* readRuntimeFx();
				const store = yield* RuntimeStoreFx;
				const checkpoint = yield* store.readCheckpoint;
				const attempt = yield* Effect.result(
					startProductionLineFx({
						ownerItemId: worker.id,
						productionUid: U.workerRun,
					}),
				);
				return {
					worker,
					beforeStart,
					attempt,
					afterStart: yield* readRuntimeFx(),
					checkpoint,
					afterCheckpoint: yield* store.readCheckpoint,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isFailure(result.attempt))
			expect(result.attempt.failure).toMatchObject({
				_tag: "ItemNotFoundError",
				itemId: result.worker.id,
			});
		expect(result.afterStart).toEqual(result.beforeStart);
		expect(result.afterCheckpoint).toEqual(result.checkpoint);
	});
});
