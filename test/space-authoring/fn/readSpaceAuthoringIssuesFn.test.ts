import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { expect, it } from "vitest";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readSpaceAuthoringIssuesFn } from "~/space-authoring/fn/readSpaceAuthoringIssuesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { timeConditions } from "~test/condition/support/timeConditions";

it("validates the addressed Space's exact local references without blocking an unfinished peer", () => {
	const candidate = SpaceSchema.parse({
		uid: "authored",
		title: "Authored",
		atmosphereUid: "atmosphere:default",
		width: 3,
		height: 3,
		board: [],
		conditions: timeConditions.conditions,
		reactions: [
			{
				uid: "react",
				title: "React",
				conditionUid: "condition:daytime",
				type: "sequence",
				outcome: [
					{
						type: "time",
						time: 0,
					},
				],
			},
		],
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				lines: [
					{
						uid: "line:authored",
						title: "Line",
						input: [],
						weight: 1,
					},
				],
			},
		],
	});
	const line = readTimerLinesFn(candidate.interval?.[0])?.[0];
	if (line === undefined) throw new Error("Missing fixture Line.");
	const peer = {
		...candidate,
		uid: "unfinished",
		reactions: undefined,
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				lines: [
					{
						...line,
						uid: "line:unfinished",
						weight: 1,
						available: "not-finished",
					},
				],
			},
		],
	};
	const config = prepareGameConfigFn({
		...studioTestConfig,
		spaces: [
			...studioTestConfig.spaces,
			candidate,
			peer,
		],
	});
	expect(readSpaceAuthoringIssuesFn(candidate, config)).toEqual([]);
	expect(
		readSpaceAuthoringIssuesFn(
			{
				...candidate,
				interval: [
					{
						uid: "interval",
						intervalMs: 100,
						lines: [
							{
								...line,
								uid: peer.interval[0].lines[0].uid,
							},
						],
					},
				],
			},
			config,
		),
	).toContainEqual(
		expect.objectContaining({
			path: [
				"interval",
				0,
				"lines",
				0,
				"uid",
			],
		}),
	);
	const issues = readSpaceAuthoringIssuesFn(
		{
			...candidate,
			reactions: [
				{
					uid: "react",
					title: "React",
					conditionUid: "missing-trigger",
					type: "sequence",
					outcome: [
						{
							type: "time",
							time: 0,
						},
					],
				},
			],
			interval: [
				{
					uid: "phase",
					intervalMs: 100,
					lines: [
						{
							...line,
							available: "missing-condition",
							input: [
								{
									type: "counter",
									target: {
										type: "query",
										itemUid: "water",
										distance: "any",
									},
									counterUid: "missing-counter",
									cost: 1,
								},
							],
						},
					],
				},
			],
		},
		config,
	);
	expect(issues.map(({ path }) => path)).toEqual(
		expect.arrayContaining([
			[
				"reactions",
				0,
				"conditionUid",
			],
			[
				"interval",
				0,
				"lines",
				0,
				"available",
			],
			[
				"interval",
				0,
				"lines",
				0,
				"input",
				0,
				"counterUid",
			],
		]),
	);
});
