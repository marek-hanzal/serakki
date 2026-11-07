import { requireReactionLinesFn } from "~test/reaction/support/requireReactionLinesFn";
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
				lines: [
					{
						uid: "line:authored",
						title: "Line",
						input: [],
					},
				].map((line) => ({
					...line,
					weight: 1,
				})),
			},
		],
	});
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
						...requireReactionLinesFn(candidate.reactions?.[0])[0],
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
				reactions: [
					{
						uid: "react",
						title: "React",
						conditionUid: "condition:daytime",
						lines: [
							{
								...requireReactionLinesFn(candidate.reactions?.[0])[0],
								uid: peer.interval[0].lines[0].uid,
							},
						].map((line) => ({
							...line,
							weight: 1,
						})),
					},
				],
			},
			config,
		),
	).toContainEqual(
		expect.objectContaining({
			path: [
				"reactions",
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
					conditionUid: "condition:daytime",
					lines: [
						{
							...requireReactionLinesFn(candidate.reactions?.[0])[0],
							input: [
								{
									type: "counter" as const,
									target: {
										type: "query" as const,
										itemUid: "water",
										distance: "any" as const,
									},
									counterUid: "missing-counter",
									cost: 1,
								},
							],
						},
					].map((line) => ({
						...line,
						weight: 1,
					})),
				},
			],
			interval: [
				{
					uid: "phase",
					intervalMs: 100,
					lines: [
						{
							...requireReactionLinesFn(candidate.reactions?.[0])[0],
							uid: "line:lifetime",
							available: "missing-condition",
							weight: 1,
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
				"interval",
				0,
				"lines",
				0,
				"available",
			],
			[
				"reactions",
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
