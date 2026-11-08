import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";

const baseItem = (id: string) =>
	({
		uid: id,

		title: id,
		description: id,
		ui: "production" as const,
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 0.8,
			materialUid: `artwork:${id}`,
		},
	}) as const;

const workerItemId = "producer:worker";
const upgradeItemId = "item:upgrade";
const fuelItemId = "item:fuel";
const workerOwnerItemId = "runtime:worker";
const upgradeOwnerItemId = "runtime:upgrade";
const fuelRuntimeItemId = "runtime:fuel";
const workerRunLineUid = "line:worker:run";
const workerFuelLineUid = "line:worker:fuel";
const upgradeLineUid = "line:upgrade:construct";

const config = GameConfigSchema.parse({
	materials: [
		workerItemId,
		upgradeItemId,
		fuelItemId,
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				frames: [],
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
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
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		[workerItemId]: {
			...timeConditions,
			...baseItem(workerItemId),
			counters: [
				{
					uid: "energy",
					title: "Energy",
					min: 0,
					max: 2,
					initial: 2,
				},
			],

			production: {
				lines: [
					{
						uid: workerRunLineUid,
						title: "Run",
						description: "Run without material.",
						input: [],
						runtimeMs: 1_000,
						ui: "default",
					},
					{
						uid: workerFuelLineUid,
						title: "Fuel",
						description: "Spend fuel and energy before producing new fuel.",
						outcome: {
							type: "sequence",
							outcome: [
								{
									type: "item",
									subject: "item",
									itemUid: fuelItemId,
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
								type: "counter",
								counterUid: "energy",
								cost: 1,
							},
							{
								type: "materials",
								query: {
									distance: "far" as const,
									selector: {
										type: "item",
										itemUid: fuelItemId,
									},
								},
								quantity: 1,
							},
						],
						runtimeMs: 1_000,
						ui: "default",
					},
				],
			},
		},
		[upgradeItemId]: {
			...timeConditions,
			...baseItem(upgradeItemId),

			production: {
				lines: [
					{
						uid: upgradeLineUid,
						title: "Construct",
						description: "Consume one worker and its work.",
						input: [
							{
								type: "materials",
								query: {
									distance: "far" as const,
									selector: {
										type: "item",
										itemUid: workerItemId,
									},
								},
								quantity: 1,
							},
						],
						runtimeMs: 1_000,
						ui: "default",
					},
				],
			},
		},
		[fuelItemId]: {
			...timeConditions,
			...baseItem(fuelItemId),
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const item = (id: string, itemUid: string, x: number) => ({
	id,
	itemUid,
	...(itemUid === workerItemId
		? {
				counters: {
					energy: {
						value: 2,
					},
				},
			}
		: {}),
	location: {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x,
			y: 0,
		},
	},
});

const state = ({
	jobs = [],
	withFuel = false,
}: {
	readonly jobs?: StateSchema.Type["jobs"];
	readonly withFuel?: boolean;
}) =>
	({
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		},
		items: [
			item(workerOwnerItemId, workerItemId, 0),
			item(upgradeOwnerItemId, upgradeItemId, 3),
			...(withFuel
				? [
						item(fuelRuntimeItemId, fuelItemId, 1),
					]
				: []),
		],
		jobs,
	}) satisfies StateSchema.Type;

describe("line input source ownership", () => {
	it("consumes a paid producer atomically and never refunds or completes its aborted work after hydration", () => {
		Effect.runSync(
			Effect.gen(function* () {
				yield* setLineSelectionFx({
					ownerItemId: workerOwnerItemId,
					selection: "default",
					productionUid: null,
				});
				const sourceJob = yield* startProductionLineFx({
					ownerItemId: workerOwnerItemId,
					productionUid: workerFuelLineUid,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const before = yield* readRuntimeFx();
				expect(before.items.some(({ id }) => id === fuelRuntimeItemId)).toBe(false);
				expect(
					before.items.find(({ id }) => id === workerOwnerItemId)?.counters?.energy.value,
				).toBe(1);
				const run = yield* resolveLineRunFx({
					runtime: before,
					ownerItemId: upgradeOwnerItemId,
					productionUid: upgradeLineUid,
				});
				expect(run.ready).toBe(true);
				expect(run.plan?.input).toEqual([
					{
						type: "materials",
						item: [
							{
								itemId: workerOwnerItemId,
							},
						],
					},
				]);
				expect(yield* readRuntimeFx()).toBe(before);

				const rejected = yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const candidate = yield* startLineRuntimeFx({
							runtime,
							ownerItemId: upgradeOwnerItemId,
							productionUid: upgradeLineUid,
						});
						expect(
							candidate.runtime.items.some(({ id }) => id === workerOwnerItemId),
						).toBe(false);
						expect(candidate.runtime.jobs.some(({ id }) => id === sourceJob.id)).toBe(
							false,
						);
						return yield* Effect.fail("rejected-consumption");
					}),
				).pipe(Effect.result);
				expect(Result.isFailure(rejected)).toBe(true);
				expect(yield* readRuntimeFx()).toBe(before);

				const consumed = yield* modifyRuntimeFx((runtime) =>
					startLineRuntimeFx({
						runtime,
						ownerItemId: upgradeOwnerItemId,
						productionUid: upgradeLineUid,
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
				expect(consumed.runtime.jobs).toEqual([
					consumed.job,
				]);
				expect(
					consumed.runtime.defaultProductionByOwnerItemId?.[workerOwnerItemId],
				).toBeUndefined();
				expect(consumed.facts).toContainEqual({
					type: "job:aborted",
					space: before.currentSpace,
					jobId: sourceJob.id,
					ownerItemId: workerOwnerItemId,
					itemUid: workerItemId,
					productionUid: workerFuelLineUid,
					reason: "owner-removed",
				});
				expect(consumed.facts).toContainEqual(
					expect.objectContaining({
						type: "item:removed",
						snapshot: expect.objectContaining({
							counters: {
								energy: {
									value: 1,
								},
							},
						}),
					}),
				);
				const hydrated = yield* fromStateFx({
					state: StateSchema.parse(
						JSON.parse(
							JSON.stringify(
								fromRuntimeFn({
									runtime: consumed.runtime,
								}),
							),
						),
					),
				});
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
					upgradeOwnerItemId,
				]);
				expect(
					(yield* checkRuntimeFx({
						runtime: later,
					})).issues,
				).toEqual([]);
			}).pipe(
				useGameFx({
					config,
					state: state({
						withFuel: true,
					}),
				}),
			),
		);
	});

	it("rejects a new start after the source was consumed by an earlier atomic start", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const { runtime: consumed } = yield* startLineRuntimeFx({
					runtime: yield* readRuntimeFx(),
					ownerItemId: upgradeOwnerItemId,
					productionUid: upgradeLineUid,
				});
				yield* modifyRuntimeFx(() =>
					Effect.succeed([
						undefined,
						consumed,
					] as const),
				);
				const beforeStart = yield* readRuntimeFx();
				const attempt = yield* Effect.result(
					startProductionLineFx({
						ownerItemId: workerOwnerItemId,
						productionUid: workerRunLineUid,
					}),
				);
				return {
					afterStart: yield* readRuntimeFx(),
					beforeStart,
					attempt,
				};
			}).pipe(
				useGameFx({
					config,
					state: state({}),
				}),
			),
		);

		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isFailure(result.attempt)) {
			expect(result.attempt.failure).toMatchObject({
				_tag: "ItemNotFoundError",
				itemId: workerOwnerItemId,
			});
		}
		expect(result.afterStart).toEqual(result.beforeStart);
	});
});
