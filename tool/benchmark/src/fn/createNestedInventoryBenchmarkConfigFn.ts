import { createBoardEntranceFn } from "../../../engine-run/src/world/fn/createBoardEntranceFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { NestedInventoryBenchmarkScenario as scenario } from "~benchmark/constant/NestedInventoryBenchmarkScenario";

const boardFn = (
	uid: number,
	title: string,
	width: number,
	height: number,
	items: readonly number[],
): GameConfigSchema.Type["spaces"][number] => ({
	uid,
	title,
	width,
	height,
	atmosphereUid: 2,
	mask: [],
	board: items.map((itemUid, index) => ({
		itemUid,
		x: index % width,
		y: Math.floor(index / width),
	})),
});

const itemFn = (uid: number, title: string): ItemSchema.Type => ({
	uid,
	title,
	ui: "detail",
	trigger: "open",
	artwork: {
		scale: 1,
		materialUid: 1,
	},
	conditions: [],
});

const lineFn = (
	uid: number,
	title: string,
	outcome: Extract<
		ProductionLineSchema.Type["outcome"],
		{
			type: "sequence";
		}
	>["outcome"],
	runtimeMs = 0,
): ProductionLineSchema.Type => ({
	uid,
	title,
	runtimeMs,
	input: [],
	ui: "default",
	outcome: {
		type: "sequence",
		outcome,
	},
});

/** One spine per crate, with bins that fork and trays that terminate. All Inventories open lazily. */
export const createNestedInventoryBenchmarkConfigFn = (): GameConfigSchema.Type => {
	const { crate, stack, bin, tray, cargoUid, workerUid, pulseCounterUid } = scenario;
	const containers = [
		{
			...crate,
			title: "Crate",
		},
		{
			...stack,
			title: "Stack",
		},
		{
			...bin,
			title: "Bin",
		},
		{
			...tray,
			title: "Tray",
		},
	];
	const globals = Array.from(
		{
			length: scenario.globalSpaces,
		},
		(_, index) =>
			boardFn(
				100 + index,
				`Warehouse ${index + 1}`,
				scenario.ownersPerGlobal,
				2,
				Array.from(
					{
						length: 2 * scenario.ownersPerGlobal,
					},
					(_, cell) => (cell < scenario.ownersPerGlobal ? crate.itemUid : cargoUid),
				),
			),
	);
	const worker: ItemSchema.Type = {
		...itemFn(workerUid, "Worker"),
		counters: [
			{
				uid: pulseCounterUid,
				initial: 0,
				min: 0,
			},
		],
		interval: [
			{
				uid: scenario.pulseIntervalUid,
				intervalMs: scenario.pulseEveryTicks * SimulationStepMs,
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: pulseCounterUid,
						delta: 1,
					},
				],
			},
		],
		production: {
			lines: [
				lineFn(scenario.workUid, "Work", [], 60_000),
			],
		},
	};
	const items = containers.map(({ itemUid, spaceUid, openUid, title }): ItemSchema.Type => {
		const open = lineFn(openUid, "Open", [
			{
				type: "space",
				space: {
					type: "inventory",
					spaceUid,
				},
			},
		]);
		return itemUid === crate.itemUid
			? {
					...itemFn(itemUid, title),
					ui: "production",
					production: {
						lines: [
							open,
							lineFn(scenario.discardUid, "Discard", [
								{
									type: "remove",
								},
							]),
						],
					},
				}
			: {
					...itemFn(itemUid, title),
					ui: "action",
					trigger: "action",
					production: {
						lines: [
							open,
						],
					},
				};
	});
	return {
		meta: {
			id: scenario.name,
			title: "Nested inventories",
			defaultSpaceSize: {
				width: 4,
				height: 4,
			},
		},
		resources: {},
		groups: [],
		counters: [
			{
				uid: pulseCounterUid,
				title: "Pulses",
			},
		],
		materials: [
			{
				uid: 1,
				title: "Container material",
				artworkUid: 3,
			},
		],
		atmospheres: [
			{
				uid: 2,
				title: "Warehouse lighting",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: globals[0].uid,
		},
		spaces: [
			...globals,
			boardFn(crate.spaceUid, "Crate inventory", 4, 3, [
				stack.itemUid,
				bin.itemUid,
				bin.itemUid,
				bin.itemUid,
				workerUid,
				cargoUid,
				cargoUid,
				cargoUid,
			]),
			boardFn(stack.spaceUid, "Stack inventory", 3, 2, [
				stack.itemUid,
				tray.itemUid,
				workerUid,
				cargoUid,
			]),
			boardFn(bin.spaceUid, "Bin inventory", 3, 2, [
				tray.itemUid,
				tray.itemUid,
				tray.itemUid,
				workerUid,
			]),
			boardFn(tray.spaceUid, "Tray inventory", 2, 2, [
				workerUid,
				cargoUid,
				cargoUid,
			]),
		],
		items: Object.fromEntries(
			[
				...items,
				worker,
				itemFn(cargoUid, "Cargo"),
				createBoardEntranceFn(
					4_000_000_000,
					1,
					globals.map(({ uid }) => uid),
				),
			].map((item) => [
				item.uid,
				item,
			]),
		),
	};
};
