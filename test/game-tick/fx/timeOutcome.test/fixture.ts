import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export type TimeOutcomePath = "job" | "interval" | "lifetime" | "reaction";

export const tableFn = (outcome: readonly OutcomeSchema.Type[]) =>
	OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				roll: [
					{
						chance: 1 as const,
						outcome,
					},
				],
			},
		],
	});

export const timeFn = (time: number): OutcomeSchema.Type => ({
	type: "time",
	time,
});

/** One assignment competes with the fixed quantum and pinned gates; unrelated work stays live. */
export const createTimeOutcomeConfigFn = (path: TimeOutcomePath) => {
	const base = createJobTestConfig();
	const logic = {
		conditions: [
			...base.items.forge.conditions,
			...[
				{
					uid: "window",
					min: 720,
					max: 721,
				},
				{
					uid: "due",
					min: 720.075,
					max: 721,
				},
				{
					uid: "noon",
					min: 720,
					max: 720,
				},
				{
					uid: "midnight",
					min: 0,
					max: 0,
				},
			].map(({ uid, min, max }) => ({
				uid,
				title: uid,
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid,
					title: uid,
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
	};
	const clockLine = {
		uid: "set-time",
		title: "Set world time",
		input: [],
		outcome: tableFn([
			timeFn(0),
			{
				...timeFn(720),
				available: "window",
			},
			{
				...timeFn(360),
				available: "midnight",
			},
		]),
	};
	const references = [
		{
			...clockLine,
			weight: 1,
		},
	];
	return GameConfigSchema.parse({
		...base,
		start: {
			...base.start,
			initialSpaceUids: [
				"home",
				"remote",
			],
		},
		atmospheres: [
			{
				uid: "atmosphere:default",
				title: "Cycle",
				lighting: DefaultAtmosphereLighting,
			},
			{
				uid: "storm",
				title: "Storm",
				lighting: {
					shadowCapacity: 1,
					frames: [
						{
							uid: "point-0",
							title: "All day",
							time: 0,
							blend: {
								duration: 0,
								angle: null,
								irregularity: 0,
							},
							frame: {
								maxBrightness: 0.9,
								bloom: 0,
								saturation: 0.8,
								body: {
									angle: 225,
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
			forge: {
				...base.items.forge,
				...logic,
				production:
					path === "job"
						? {
								maxQueueSize: 1,
								defaultLineUid: "set-time",
								lines: [
									{
										...clockLine,
										uid: "set-time",
										runtimeMs: {
											base: 100,
										},
										ui: "default",
									},
								],
							}
						: undefined,
				interval:
					path === "interval"
						? {
								intervalMs: 200,
								lines: [
									{
										...clockLine,
										weight: 1,
									},
								],
							}
						: undefined,
				lifetime:
					path === "lifetime"
						? {
								durationMs: 200,
								lines: [
									{
										...clockLine,
										weight: 1,
									},
								],
							}
						: undefined,
				reactions:
					path === "reaction"
						? [
								{
									uid: "clock-due",
									title: "Clock due",
									conditionUid: "due",
									lines: references,
								},
							]
						: undefined,
			},
			water: {
				...base.items.water,
				...logic,
				counters: [
					{
						uid: "seen",
						title: "Seen",
						initial: 0,
						min: {
							base: 0,
						},
						max: {
							base: 10,
							influences: [
								{
									uid: "noon-bound",
									title: "Noon bound",
									conditionUid: "noon",
									modifier: {
										type: "adjustment",
										adjust: -5,
									},
								},
							],
						},
					},
				],

				reactions: [
					{
						uid: "on-noon",
						title: "On noon",
						conditionUid: "noon",
						lines: [
							{
								uid: "observe",
								title: "Observe noon",
								input: [],
								outcome: tableFn([
									{
										type: "counter",
										counterUid: "seen",
										target: {
											type: "self",
										},
										delta: 1,
									},
								]),
								weight: 1,
							},
						],
					},
				],
			},
			tool: {
				...base.items.tool,

				production: {
					maxQueueSize: 1,
					defaultLineUid: "work",
					lines: [
						{
							uid: "work",
							title: "Work",
							input: [],
							runtimeMs: {
								base: 10000,
							},
							ui: "default",
						},
					],
				},
				lifetime: {
					durationMs: 10000,
					lines: [],
				},
				interval: {
					intervalMs: 10000,
					lines: [],
				},
			},
		},
	});
};
