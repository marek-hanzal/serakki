import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const ConditionTestUids = {
	owner: 1,
	stock: 2,
	counter: 10,
	otherCounter: 11,
	group: 20,
	home: 100,
	room: 101,
	wide: 102,
	atmosphere: 200,
	dawn: 201,
	noon: 202,
	dusk: 203,
	bare: 210,
	material: 900,
	artwork: 901,
} as const;
/** Line and Condition UIDs share the definition namespace, so each gated line is offset. */
export const conditionLineOffset = 1000;
const U = ConditionTestUids;

const frame = {
	maxBrightness: 1,
	bloom: 0,
	saturation: 1,
	board: {
		color: "#FFFFFF",
		intensity: 1,
	},
	items: {
		color: "#FFFFFF",
		intensity: 1,
	},
};
const phaseFn = (uid: number, time: number, duration: number) => ({
	uid,
	title: `Phase ${uid}`,
	time,
	blend: {
		duration,
	},
	frame,
});
const itemFn = (uid: number) => ({
	uid,
	title: `Item ${uid}`,
	ui: "detail",
	trigger: "open",
	artwork: {
		scale: 1,
		materialUid: U.material,
	},
});
const spaceFn = (uid: number, size: number) => ({
	uid,
	title: `Space ${uid}`,
	width: size,
	height: size,
	atmosphereUid: U.atmosphere,
	board: [],
});

export namespace createConditionTestConfig {
	export interface Props {
		readonly conditions: readonly z.input<typeof ConditionSchema>[];
		readonly ownerCounters?: readonly InitialCounterSchema.Type[];
	}
}

/**
 * The owner (in the Group) gates one start-only line per Condition; the stock Item is inert.
 * The daily Atmosphere's first phase starts after midnight and blends across it.
 */
export const createConditionTestConfig = ({
	conditions,
	ownerCounters,
}: createConditionTestConfig.Props) =>
	GameConfigSchema.parse({
		groups: [
			{
				uid: U.group,
				title: "Group",
			},
		],
		counters: [
			{
				uid: U.counter,
				title: "Counter",
			},
			{
				uid: U.otherCounter,
				title: "Other counter",
			},
		],
		materials: [
			createTestMaterial(U.material, U.artwork),
		],
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Daily",
				lighting: {
					shadowCapacity: 1,
					phases: [
						phaseFn(U.dawn, 0.1, 30.2),
						phaseFn(U.noon, 720, 30),
						phaseFn(U.dusk, 1080, 0),
					],
				},
			},
			{
				uid: U.bare,
				title: "Bare",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		cursors: {},
		resources: {
			hero: U.artwork,
		},
		meta: {
			id: "game:condition",
			title: "Condition",
			defaultSpaceSize: {
				width: 10,
				height: 10,
			},
		},
		spaces: [
			spaceFn(U.home, 10),
			spaceFn(U.room, 10),
			spaceFn(U.wide, 64),
		],
		start: {
			time: 720,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: {
			[U.owner]: {
				...itemFn(U.owner),
				ui: "production",
				groups: [
					U.group,
				],
				...(ownerCounters === undefined
					? {}
					: {
							counters: ownerCounters,
						}),
				conditions,
				production: {
					lines: conditions.map(({ uid }) => ({
						uid: conditionLineOffset + uid,
						title: `Line ${uid}`,
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 0,
						available: uid,
					})),
				},
			},
			[U.stock]: itemFn(U.stock),
		},
	});
