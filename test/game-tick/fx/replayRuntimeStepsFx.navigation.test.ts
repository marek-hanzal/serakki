import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";

const base = (uid: string) => ({
	ui: "simple-production",
	trigger: "open",
	uid,
	progress: "default",
	title: uid,
	description: uid,
	artwork: {
		scale: 1,
		materialUid: `artwork:${uid}`,
	},
});
const line = (uid: string, space: SpaceDestinationSchema.Type) => ({
	...constantLineConditions,
	uid,
	title: uid,
	input: [],
	outcome: {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				...constantOutcomeConditions,
				roll: [
					{
						chance: 1,
						outcome: [
							{
								type: "space",
								space,
								...constantOutcomeConditions,
							},
						],
					},
				],
			},
		],
	},
});
const createConfigFn = (destination: SpaceDestinationSchema.Type) =>
	GameConfigSchema.parse({
		materials: [
			"outward",
			"inward",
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
			id: "navigation-replay",
			title: "Navigation replay",
			board: {
				width: 3,
				height: 1,
			},
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "start",
				title: "Start",
				width: 3,
				height: 1,
				board: [],
			},
			{
				uid: "remote",
				title: "remote",
				width: 3,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-2",
				title: "room-2",
				width: 3,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "start",
			initialSpaceUids: [
				"start",
			],
		},
		items: {
			outward: {
				...constantConditions,
				...base("outward"),
				lines: [
					line("outward-line", {
						type: "space",
						spaceUid: "remote",
					}),
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "outward-line",
							lineUid: "outward-line",
							runtimeMs: 100,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			inward: {
				...constantConditions,
				...base("inward"),
				lines: [
					line("inward-line", destination),
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "inward-line",
							lineUid: "inward-line",
							runtimeMs: 200,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
	});
const runFn = (steps: number[], destination: SpaceDestinationSchema.Type = "previous") => {
	const config = createConfigFn(destination);
	return Effect.runSync(
		Effect.gen(function* () {
			expect(
				(yield* validateGameConfigFx({
					config,
					provenance: {
						items: {},
					},
				})).filter((d) => d.severity === "error"),
			).toEqual([]);
			for (const [x, id] of [
				"outward",
				"inward",
			].entries()) {
				yield* spawnItemFx({
					id,
					itemUid: id,
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "start",
						}),
						position: {
							x,
							y: 0,
						},
					},
				});
				yield* enqueueLineFx({
					ownerItemId: id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: `${id}-line`,
					}),
				});
			}
			for (const elapsedMs of steps) {
				yield* advanceRuntimeElapsedFx({
					elapsedMs,
				});
			}
			const result = yield* readRuntimeFx();
			expect(
				(yield* checkRuntimeFx({
					runtime: result,
				})).issues,
			).toEqual([]);
			return {
				events: (yield* (yield* RuntimeStoreFx).read).events.filter(
					(event) => event.type === "current-space:changed",
				),
				time: result.time,
				currentSpace: result.currentSpace,
				previousSpace: result.previousSpace,
				jobs: result.jobs.length,
				queue: result.jobQueue.length,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
};

it("settles Previous Space between navigation steps sharing one publication", () => {
	const split = runFn([
		100,
		BackgroundSimulationWindowMs * 2,
	]);
	const grouped = runFn([
		100 + BackgroundSimulationWindowMs * 2,
	]);
	expect(grouped).toMatchObject({
		time: 720 + (1 + (BackgroundSimulationWindowMs * 2) / 100) * 0.0375,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "start",
		}),
		previousSpace: readSpaceInstanceIdFn({
			spaceUid: "remote",
		}),
		jobs: 0,
		queue: 0,
	});
	expect(grouped.currentSpace).toBe(split.currentSpace);
	expect(grouped.previousSpace).toBe(split.previousSpace);
	// The outer transition is net-zero, despite navigation in both complete steps.
	expect(grouped.events).toEqual([]);
});

it("does not overwrite the last fixed step's history with the outer transaction origin", () => {
	const split = runFn(
		[
			100,
			BackgroundSimulationWindowMs * 2,
		],
		{
			type: "space",
			spaceUid: "room-2",
		},
	);
	const grouped = runFn(
		[
			100 + BackgroundSimulationWindowMs * 2,
		],
		{
			type: "space",
			spaceUid: "room-2",
		},
	);
	expect(grouped).toMatchObject({
		time: 720 + (1 + (BackgroundSimulationWindowMs * 2) / 100) * 0.0375,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "room-2",
		}),
		previousSpace: readSpaceInstanceIdFn({
			spaceUid: "remote",
		}),
		jobs: 0,
		queue: 0,
	});
	expect(grouped.previousSpace).toBe(split.previousSpace);
	expect(grouped.events).toEqual([
		{
			type: "current-space:changed",
			previousSpace: readSpaceInstanceIdFn({
				spaceUid: "start",
			}),
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
		},
	]);
});
