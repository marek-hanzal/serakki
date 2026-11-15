import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { timeConditions } from "~test/condition/support/timeConditions";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";

const U = {
	outward: 11,
	inward: 12,
	start: 21,
	remote: 22,
	room2: 23,
	atmosphere: 31,
	hero: 41,
	outwardLine: 101,
	inwardLine: 102,
} as const;
const base = (uid: number, title: string) => ({
	ui: "detail",
	trigger: "open",
	uid,
	title,
	description: title,
	artwork: {
		scale: 1,
		materialUid: uid + 40,
	},
});
const line = (uid: number, space: SpaceDestinationSchema.Type) => ({
	uid,
	title: String(uid),
	input: [],
	outcome: {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				roll: [
					{
						chance: 1,
						outcome: [
							{
								type: "space",
								space,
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
		groups: [],
		counters: [],
		materials: [
			U.outward,
			U.inward,
		].map((uid) => createTestMaterial(uid + 40, uid + 50)),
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
			id: "navigation-replay",
			title: "Navigation replay",
			defaultSpaceSize: {
				width: 3,
				height: 1,
			},
		},
		spaces: [
			{
				atmosphereUid: U.atmosphere,
				uid: U.start,
				title: "Start",
				width: 3,
				height: 1,
				board: [],
			},
			{
				uid: U.remote,
				title: "remote",
				width: 3,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.room2,
				title: "room-2",
				width: 3,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: U.start,
			initialSpaceUids: [
				U.start,
			],
		},
		items: {
			[U.outward]: {
				...timeConditions({
					daytime: 1001,
					daytimeRuleSet: 1002,
					nighttime: 1003,
					nighttimeRuleSet: 1004,
				}),
				...base(U.outward, "outward"),

				production: {
					lines: [
						{
							...line(U.outwardLine, {
								type: "space",
								spaceUid: U.remote,
							}),
							uid: U.outwardLine,
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			[U.inward]: {
				...timeConditions({
					daytime: 1101,
					daytimeRuleSet: 1102,
					nighttime: 1103,
					nighttimeRuleSet: 1104,
				}),
				...base(U.inward, "inward"),

				production: {
					lines: [
						{
							...line(U.inwardLine, destination),
							uid: U.inwardLine,
							runtimeMs: 200,
							ui: "default",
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
			for (const [x, [itemUid, productionUid]] of [
				[
					U.outward,
					U.outwardLine,
				],
				[
					U.inward,
					U.inwardLine,
				],
			].entries()) {
				const owner = yield* spawnItemFx({
					itemUid,
					spaceUid: U.start,
					position: {
						x,
						y: 0,
					},
				});
				yield* startProductionLineFx({
					ownerItemId: owner.id,
					productionUid,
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
				spaces: result.spaces,
				time: result.time,
				currentSpace: result.currentSpace,
				previousSpace: result.previousSpace,
				jobs: result.jobs.length,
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
		SimulationStepMs * 2,
	]);
	const grouped = runFn([
		100 + SimulationStepMs * 2,
	]);
	expect(grouped).toMatchObject({
		time: 720 + (1 + (SimulationStepMs * 2) / 100) * 0.0375,
		currentSpace: readSpaceInstanceIdFn({
			spaces: grouped.spaces,
			spaceUid: U.start,
		}),
		previousSpace: readSpaceInstanceIdFn({
			spaces: grouped.spaces,
			spaceUid: U.remote,
		}),
		jobs: 0,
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
			SimulationStepMs * 2,
		],
		{
			type: "space",
			spaceUid: U.room2,
		},
	);
	const grouped = runFn(
		[
			100 + SimulationStepMs * 2,
		],
		{
			type: "space",
			spaceUid: U.room2,
		},
	);
	expect(grouped).toMatchObject({
		time: 720 + (1 + (SimulationStepMs * 2) / 100) * 0.0375,
		currentSpace: readSpaceInstanceIdFn({
			spaces: grouped.spaces,
			spaceUid: U.room2,
		}),
		previousSpace: readSpaceInstanceIdFn({
			spaces: grouped.spaces,
			spaceUid: U.remote,
		}),
		jobs: 0,
	});
	expect(grouped.previousSpace).toBe(split.previousSpace);
	expect(grouped.events).toEqual([
		{
			type: "current-space:changed",
			previousSpace: readSpaceInstanceIdFn({
				spaces: grouped.spaces,
				spaceUid: U.start,
			}),
			currentSpace: readSpaceInstanceIdFn({
				spaces: grouped.spaces,
				spaceUid: U.room2,
			}),
		},
	]);
});
