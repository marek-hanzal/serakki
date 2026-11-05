import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";

import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export type TimeOutcomePath = "job" | "interval" | "lifetime" | "reaction";

export const tableFn = (outcome: readonly OutcomeSchema.Type[]) =>
	OutcomeTableSchema.parse({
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
				ruleSets: [
					{
						uid,
						title: uid,
						not: false,
						rules: [
							{
								type: "time",
								min,
								max,
								not: false,
							},
						],
					},
				],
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
			lineUid: clockLine.uid,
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
					type: "fixed",
					shadowCapacity: 1,
					frame: DefaultAtmosphereLighting.night,
				},
			},
		],
		items: {
			forge: {
				...base.items.forge,
				...logic,
				lines:
					path === "reaction"
						? [
								clockLine,
							]
						: [],
				production:
					path === "job"
						? {
								maxQueueSize: 1,
								lines: [
									{
										uid: "set-time",
										line: clockLine,
										runtimeMs: 100,
										default: true,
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
										line: clockLine,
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
										line: clockLine,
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
						min: 0,
						max: 10,
						influences: [
							{
								uid: "noon-bound",
								title: "Noon bound",
								conditionUid: "noon",
								modifier: {
									type: "counter-adjustment",
									bound: "max",
									adjust: -5,
								},
							},
						],
					},
				],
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
								operation: "add",
								amount: 1,
							},
						]),
					},
				],
				reactions: [
					{
						uid: "on-noon",
						title: "On noon",
						conditionUid: "noon",
						lines: [
							{
								lineUid: "observe",
								weight: 1,
							},
						],
					},
				],
			},
			tool: {
				...base.items.tool,
				lines: [],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "work",
							line: {
								uid: "work",
								title: "Work",
								input: [],
							},
							runtimeMs: 10000,
							default: true,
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
