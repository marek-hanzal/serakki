import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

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
const phaseFn = (uid: number, timeOfDayMs: number, durationMs: number) => ({
	uid,
	title: `Phase ${uid}`,
	timeOfDayMs,
	blend: {
		durationMs,
	},
	frame,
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
	createTestConfigFn({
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
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Daily",
				lighting: {
					shadowCapacity: 1,
					phases: [
						phaseFn(U.dawn, 6_000, 1_812_000),
						phaseFn(U.noon, 43_200_000, 1_800_000),
						phaseFn(U.dusk, 64_800_000, 0),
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
		spaces: [
			{
				uid: U.home,
				width: 10,
				height: 10,
			},
			{
				uid: U.room,
				width: 10,
				height: 10,
			},
			{
				uid: U.wide,
				width: 64,
				height: 64,
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: [
			{
				uid: U.owner,
				ui: "production",
				groups: [
					U.group,
				],
				counters: ownerCounters && [
					...ownerCounters,
				],
				conditions: [
					...conditions,
				],
				production: {
					lines: conditions.map(({ uid }) => ({
						uid: conditionLineOffset + uid,
						title: `Line ${uid}`,
						input: [],
						outcome: {
							type: "sequence" as const,
							outcome: [],
						},
						runtimeMs: 0,
						available: uid,
					})),
				},
			},
			{
				uid: U.stock,
			},
		],
	});
