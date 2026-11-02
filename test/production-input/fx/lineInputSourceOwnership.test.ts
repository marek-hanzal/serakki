import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { autofillLineInputsFx } from "~test/support/autofillLineInputsFx";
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
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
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
		board: {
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
			...constantConditions,
			...baseItem(workerItemId),
			lines: [
				{
					...constantLineConditions,
					uid: workerRunLineUid,
					title: "Run",
					description: "Run without material.",
					input: [],
				},
				{
					...constantLineConditions,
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
							quantity: {
								min: 1,
								max: 1,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 2,
				lines: [
					{
						uid: workerRunLineUid,
						lineUid: workerRunLineUid,
						runtimeMs: 1_000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: workerFuelLineUid,
						lineUid: workerFuelLineUid,
						runtimeMs: 1_000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		[upgradeItemId]: {
			...constantConditions,
			...baseItem(upgradeItemId),
			lines: [
				{
					...constantLineConditions,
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
							quantity: {
								min: 1,
								max: 1,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: upgradeLineUid,
						lineUid: upgradeLineUid,
						runtimeMs: 1_000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		[fuelItemId]: {
			...constantConditions,
			...baseItem(fuelItemId),
			lines: [],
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
	it("keeps an active owner out of autofill", () => {
		const activeState = state({
			jobQueue: [
				queueRequest(upgradeRequestId, upgradeOwnerItemId, upgradeLineUid),
			],
			jobs: [
				{
					id: workerRunRequestId,
					ownerItemId: workerOwnerItemId,
					lineUid: workerRunLineUid,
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
				const autofill = yield* autofillLineInputsFx({
					ownerItemId: upgradeOwnerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: upgradeLineUid,
					}),
				});
				return {
					after: yield* readRuntimeFx(),
					autofill,
					before,
				};
			}).pipe(
				useGameFx({
					config,
					state: activeState,
				}),
			),
		);

		expect(result.autofill).toEqual({
			remainingMissingQuantity: 1,
			scheduledQuantity: 0,
		});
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

	it("rejects an enqueue committed after the source entered delivery", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* autofillLineInputsFx({
					ownerItemId: upgradeOwnerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: upgradeLineUid,
					}),
				});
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
				_tag: "ItemNotOnBoardError",
				itemId: workerOwnerItemId,
			});
		}
		expect(result.afterEnqueue).toEqual(result.beforeEnqueue);
	});
});
