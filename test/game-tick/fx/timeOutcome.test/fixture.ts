import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export type TimeOutcomePath = "job" | "interval" | "lifetime" | "reaction";

export const tableFn = (outcome: readonly OutcomeSchema.Type[]) =>
	OutcomeTableSchema.parse([
		{
			weight: 1,
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed" as const,
					outcome,
				},
			],
		},
	]);

export const timeFn = (time: number): OutcomeSchema.Type => ({
	type: "time",
	time,
	...constantOutcomeConditions,
});

/** One assignment competes with the fixed quantum and pinned gates; unrelated work stays live. */
export const createTimeOutcomeConfigFn = (path: TimeOutcomePath) => {
	const base = createJobTestConfig();
	const logic = {
		ruleSets: [
			...base.items.forge.ruleSets,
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
				rules: [
					{
						type: "time",
						min,
						max,
						not: false,
					},
				],
			})),
		],
		conditions: [
			...base.items.forge.conditions,
			...[
				"window",
				"due",
				"noon",
				"midnight",
			].map((uid) => ({
				uid,
				title: uid,
				ruleSets: [
					{
						ruleSetUid: uid,
						not: false,
					},
				],
			})),
		],
	};
	const clockLine = {
		uid: "set-time",
		title: "Set world time",
		input: [],
		...constantLineConditions,
		outcome: tableFn([
			timeFn(0),
			{
				...timeFn(720),
				enable: "window",
			},
			{
				...timeFn(360),
				enable: "midnight",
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
				lines: [
					clockLine,
				],
				production:
					path === "job"
						? {
								maxQueueSize: 1,
								lines: [
									{
										uid: "set-time",
										lineUid: clockLine.uid,
										runtimeMs: 100,
										default: true,
										ui: "default",
										show: "condition:always",
										hide: "condition:never",
									},
								],
							}
						: undefined,
				interval:
					path === "interval"
						? {
								intervalMs: 200,
								lines: references,
							}
						: undefined,
				lifetime:
					path === "lifetime"
						? {
								durationMs: 200,
								lines: references,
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
						name: "seen",
						title: "Seen",
						initial: 0,
						min: 0,
						max: 10,
						influences: [
							"noon-bound",
						],
					},
				],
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
				lines: [
					{
						uid: "observe",
						title: "Observe noon",
						input: [],
						...constantLineConditions,
						outcome: tableFn([
							{
								type: "counter",
								counterUid: "seen",
								target: {
									type: "self",
								},
								operation: "add",
								amount: 1,
								...constantOutcomeConditions,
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
				lines: [
					{
						uid: "work",
						title: "Work",
						input: [],
						...constantLineConditions,
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "work",
							lineUid: "work",
							runtimeMs: 10000,
							default: true,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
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
