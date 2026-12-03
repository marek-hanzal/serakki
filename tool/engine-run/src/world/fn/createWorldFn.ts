import { createBoardEntranceFn } from "./createBoardEntranceFn";
import type { z } from "zod";
import type { GameConfigSchema } from "../../../../../@game/src/game-config/schema/GameConfigSchema";
import { SimulationStepMs } from "../../../../../@game/src/simulation-time/constant/SimulationStepMs";
import type { WorldSchema } from "../schema/WorldSchema";

/** Builds global Boards and the reusable Inventory opened by the holder on each Board. */
export const createWorldFn = (world: WorldSchema.Type) => {
	const holderUid = 1;
	const workerUid = 2;
	const counterUid = 3;
	const intervalUid = 4;
	const atmosphereUid = 5;
	const materialUid = 6;
	const recipeUid = 8;
	const inventoryUid = 9;
	const firstSpaceUid = 16;
	const { width, height, globalSpaces, itemsPerSpace } = world;
	const board = [
		{
			itemUid: holderUid,
			x: 0,
			y: 0,
		},
		...Array.from(
			{
				length: itemsPerSpace,
			},
			(_, index) => ({
				itemUid: workerUid,
				x: (index + 1) % width,
				y: Math.floor((index + 1) / width),
			}),
		),
	];
	const layout = {
		width,
		height,
		atmosphereUid,
		board,
	};
	const globals = Array.from(
		{
			length: globalSpaces,
		},
		(_, index) => ({
			uid: firstSpaceUid + index,
			title: `Global ${index + 1}`,
			...layout,
		}),
	);
	const artwork = {
		scale: 1,
		materialUid,
	};
	const config = {
		meta: {
			id: "game:pulse",
			title: "Pulse",
			defaultSpaceSize: {
				width,
				height,
			},
		},
		resources: {},
		materials: [
			{
				uid: materialUid,
				artworkUid: 7,
				title: "Fixture",
			},
		],
		atmospheres: [
			{
				uid: atmosphereUid,
				title: "Default",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		groups: [],
		counters: [
			{
				uid: counterUid,
				title: "Pulse",
			},
		],
		spaces: [
			...globals,
			{
				uid: inventoryUid,
				title: "Inventory",
				...layout,
			},
		],
		start: {
			timeOfDayMs: 0,
			currentSpaceUid: firstSpaceUid,
		},
		items: {
			10: createBoardEntranceFn(
				10,
				materialUid,
				globals.map(({ uid }) => uid),
			),
			[holderUid]: {
				uid: holderUid,
				title: "Inventory Holder",
				ui: "production",
				trigger: "open",
				artwork,
				production: {
					lines: [
						{
							uid: recipeUid,
							title: "Open Inventory",
							ui: "default",
							runtimeMs: SimulationStepMs,
							input: [],
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "space",
										space: {
											type: "inventory",
											spaceUid: inventoryUid,
										},
									},
								],
							},
						},
					],
				},
			},
			[workerUid]: {
				uid: workerUid,
				title: "Pulse Counter",
				ui: "detail",
				trigger: "open",
				artwork,
				counters: [
					{
						uid: counterUid,
						initial: 0,
						min: 0,
						max: 1,
					},
				],
				interval: [
					{
						uid: intervalUid,
						intervalMs: world.intervalMs,
						type: "sequence",
						outcome: [
							{
								type: "counter",
								counterUid,
								delta: 1,
							},
							{
								type: "counter",
								counterUid,
								delta: -1,
							},
						],
					},
				],
			},
		},
	} satisfies z.input<GameConfigSchema>;
	return {
		config,
		holderUid,
		workerUid,
		recipeUid,
		inventoryUid,
	};
};
