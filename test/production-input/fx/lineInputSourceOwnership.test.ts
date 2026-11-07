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
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";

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
	it("keeps an active owner out of material admission", () => {
		const activeState = state({
			jobs: [
				{
					id: workerRunRequestId,
					ownerItemId: workerOwnerItemId,
					productionUid: workerRunLineUid,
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
					productionUid: upgradeLineUid,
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
