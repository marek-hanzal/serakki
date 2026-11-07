import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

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
const workerRunRequestId = "job:worker:run";
const upgradeRequestId = "job:upgrade";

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

			production: {
				maxQueueSize: 2,
				lines: [
					{
						uid: workerRunLineUid,
						title: "Run",
						description: "Run without material.",
						input: [],
						runtimeMs: {
							base: 1_000,
						},
						ui: "default",
					},
					{
						uid: workerFuelLineUid,
						title: "Fuel",
						description: "Wait for fuel.",
						input: [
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
						runtimeMs: {
							base: 1_000,
						},
						ui: "default",
					},
				],
			},
		},
		[upgradeItemId]: {
			...timeConditions,
			...baseItem(upgradeItemId),

			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: upgradeLineUid,
						title: "Construct",
						description: "Consume one idle worker.",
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
						runtimeMs: {
							base: 1_000,
						},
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
	jobQueue,
	jobs = [],
	withFuel = false,
}: {
	readonly jobQueue: NonNullable<StateSchema.Type["jobQueue"]>;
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
		jobQueue,
	}) satisfies StateSchema.Type;

const queueRequest = (id: string, ownerItemId: string, lineUid: string) => ({
	id,
	ownerItemId,
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: lineUid,
	}),
});

describe("line input source ownership", () => {
	it("keeps an active owner out of material admission", () => {
		const activeState = state({
			jobQueue: [
				queueRequest(upgradeRequestId, upgradeOwnerItemId, upgradeLineUid),
			],
			jobs: [
				{
					id: workerRunRequestId,
					ownerItemId: workerOwnerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: workerRunLineUid,
					}),
					durationMs: 1_000,
					remainingMs: 900,
				},
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* setLineSelectionFx({
					ownerItemId: workerOwnerItemId,
					selection: "default",
					productionUid: null,
				});
				const before = yield* readRuntimeFx();
				const run = yield* resolveLineRunFx({
					runtime: before,
					ownerItemId: upgradeOwnerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: upgradeLineUid,
					}),
				});
				return {
					after: yield* readRuntimeFx(),
					run,
					before,
				};
			}).pipe(
				useGameFx({
					config,
					state: activeState,
				}),
			),
		);

		expect(result.run.ready).toBe(false);
		expect(result.run.plan).toBeUndefined();
		expect(result.after).toEqual(result.before);
	});

	it("lets an earlier active job win without invalidating the later upgrade request", () => {
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config,
					state: state({
						jobQueue: [
							queueRequest(workerRunRequestId, workerOwnerItemId, workerRunLineUid),
							queueRequest(upgradeRequestId, upgradeOwnerItemId, upgradeLineUid),
						],
					}),
				}),
			),
		);
		const issues = Effect.runSync(
			checkRuntimeFx({
				runtime,
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(issues.issues).toEqual([]);
		expect(runtime.jobs).toEqual([
			expect.objectContaining({
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: workerRunLineUid,
				}),
				ownerItemId: workerOwnerItemId,
			}),
		]);
		expect(runtime.jobQueue).toEqual([
			queueRequest(upgradeRequestId, upgradeOwnerItemId, upgradeLineUid),
		]);
		expect(runtime.items.find(({ id }) => id === workerOwnerItemId)?.location.scope).toBe(
			"board",
		);
	});

	it("rejects enqueue after the source was consumed by an earlier atomic start", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const [, consumed] = yield* startLineRuntimeFx({
					runtime: yield* readRuntimeFx(),
					ownerItemId: upgradeOwnerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: upgradeLineUid,
					}),
				});
				yield* modifyRuntimeFx(() =>
					Effect.succeed([
						undefined,
						consumed,
					] as const),
				);
				const beforeEnqueue = yield* readRuntimeFx();
				const enqueue = yield* Effect.result(
					enqueueLineFx({
						ownerItemId: workerOwnerItemId,
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: workerRunLineUid,
						}),
					}),
				);
				return {
					afterEnqueue: yield* readRuntimeFx(),
					beforeEnqueue,
					enqueue,
				};
			}).pipe(
				useGameFx({
					config,
					state: state({
						jobQueue: [],
					}),
				}),
			),
		);

		expect(Result.isFailure(result.enqueue)).toBe(true);
		if (Result.isFailure(result.enqueue)) {
			expect(result.enqueue.failure).toMatchObject({
				_tag: "ItemNotFoundError",
				itemId: workerOwnerItemId,
			});
		}
		expect(result.afterEnqueue).toEqual(result.beforeEnqueue);
	});
});
