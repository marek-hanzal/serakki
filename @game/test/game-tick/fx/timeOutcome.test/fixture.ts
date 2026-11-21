// long-file: 277 lines; timeOutcome config fixture: one job/interval time-outcome config and its UIDs; the bulk is literal outcome tables.
import type { z } from "zod";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

export const TimeOutcomeUids = {
	window: 601,
	due: 603,
	noon: 605,
	midnight: 607,
	waterWindow: 611,
	waterDue: 613,
	waterNoon: 615,
	waterMidnight: 617,
	seen: 621,
	setTime: 622,
	clock: 623,
	onNoon: 624,
	work: 625,
	interval: 626,
	phase: 627,
	storm: 628,
	stormPhase: 629,
} as const;
const T = TimeOutcomeUids;

export type TimeOutcomePath = "job" | "interval";

const tableFn = (outcome: readonly z.infer<typeof OutcomeSchema>[]) =>
	OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				roll: [
					{
						chance: 100 as const,
						outcome,
					},
				],
			},
		],
	});

const timeFn = (time: number): z.infer<typeof OutcomeSchema> => ({
	type: "time",
	timeOfDayMs: time,
});

/** One assignment competes with the fixed quantum and pinned gates; unrelated work stays live. */
export const createTimeOutcomeConfigFn = (path: TimeOutcomePath) => {
	const base = createJobTestConfig();
	const logicFn = (water: boolean) => ({
		conditions: [
			...base.items[water ? U.water : U.forge].conditions,
			...[
				{
					uid: water ? T.waterWindow : T.window,
					title: "window",
					min: 43_200_000,
					max: 43_260_000,
				},
				{
					uid: water ? T.waterDue : T.due,
					title: "due",
					min: 43_204_500,
					max: 43_260_000,
				},
				{
					uid: water ? T.waterNoon : T.noon,
					title: "noon",
					min: 43_200_000,
					max: 43_200_001,
				},
				{
					uid: water ? T.waterMidnight : T.midnight,
					title: "midnight",
					min: 0,
					max: 1,
				},
			].map(({ uid, title, min, max }) => ({
				uid,
				title,
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: uid + 1,
					title,
					not: false,
					children: [
						{
							type: "time",
							min,
							max,
							not: false,
						},
					],
				},
			})),
		],
	});
	const clockLine = {
		uid: T.setTime,
		title: "Set world time",
		input: [],
		outcome: tableFn([
			timeFn(0),
			{
				...timeFn(43_200_000),
				available: T.window,
			},
			{
				...timeFn(21_600_000),
				available: T.midnight,
			},
		]),
	};
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: T.seen,
				title: "Seen",
			},
		],
		start: {
			...base.start,
			initialSpaceUids: [
				U.home,
				U.remote,
			],
		},
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Cycle",
				lighting: DefaultAtmosphereLighting,
			},
			{
				uid: T.storm,
				title: "Storm",
				lighting: {
					shadowCapacity: 1,
					phases: [
						{
							uid: T.stormPhase,
							title: "All day",
							timeOfDayMs: 0,
							blend: {
								durationMs: 0,
							},
							frame: {
								maxBrightness: 0.9,
								bloom: 0,
								saturation: 0.8,
								body: {
									strength: 0.18,
								},
								board: {
									color: "#7674A8",
									intensity: 0.025,
								},
								items: {
									color: "#7674A8",
									intensity: 0.025,
								},
							},
						},
					],
				},
			},
		],
		items: {
			[U.forge]: {
				...base.items[U.forge],
				...logicFn(false),
				production:
					path === "job"
						? {
								lines: [
									{
										...clockLine,
										uid: T.setTime,
										runtimeMs: 200,
										ui: "default",
									},
								],
							}
						: undefined,
				interval:
					path === "interval"
						? [
								{
									uid: T.clock,
									intervalMs: 200,
									...tableFn([
										timeFn(0),
										{
											...timeFn(43_200_000),
											available: T.window,
										},
										{
											...timeFn(21_600_000),
											available: T.midnight,
										},
									]),
								},
							]
						: undefined,
			},
			[U.water]: {
				...base.items[U.water],
				...logicFn(true),
				counters: [
					{
						uid: T.seen,
						initial: 0,
						min: 0,
						max: 10,
					},
				],

				interval: [
					{
						uid: T.onNoon,
						intervalMs: 100,
						available: T.waterNoon,
						...tableFn([
							{
								type: "counter",
								counterUid: T.seen,
								delta: 1,
							},
						]),
					},
				],
			},
			[U.tool]: {
				...base.items[U.tool],
				production: {
					lines: [
						{
							uid: T.work,
							title: "Work",
							input: [],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 10000,
							ui: "default",
						},
					],
				},
				interval: [
					{
						uid: T.interval,
						intervalMs: 10000,
						type: "sequence",
						outcome: [],
					},
					{
						uid: T.phase,
						intervalMs: 10000,
						type: "sequence",
						outcome: [],
					},
				],
			},
		},
	});
};
