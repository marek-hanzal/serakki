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
					line,
					weight: 1,
				})),
			},
		],
	});
	const peer = {
		...candidate,
		uid: "unfinished",
		reactions: undefined,
		interval: {
			intervalMs: 100,
			lines: [
				{
					line: {
						...candidate.reactions![0].lines[0].line,
						uid: "line:unfinished",
					},
					weight: 1,
					available: "not-finished",
				},
			],
		},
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
								...candidate.reactions![0].lines[0].line,
								uid: peer.interval.lines[0].line.uid,
							},
						].map((line) => ({
							line,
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
				"line",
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
							...candidate.reactions![0].lines[0].line,
							input: [
								{
									type: "counter" as const,
									target: {
										type: "query" as const,
										query: {
											selector: {
												type: "item" as const,
												itemUid: "water",
											},
											distance: "any" as const,
										},
									},
									counterUid: "missing-counter",
									cost: 1,
								},
							],
						},
					].map((line) => ({
						line,
						weight: 1,
					})),
				},
			],
			lifetime: {
				durationMs: 100,
				lines: [
					{
						line: {
							...candidate.reactions![0].lines[0].line,
							uid: "line:lifetime",
						},
						available: "missing-condition",
						weight: 1,
					},
				],
			},
		},
		config,
	);
	expect(issues.map(({ path }) => path)).toEqual(
		expect.arrayContaining([
			[
				"lifetime",
				"lines",
				0,
				"available",
			],
			[
				"reactions",
				0,
				"lines",
				0,
				"line",
				"input",
				0,
				"counterUid",
			],
		]),
	);
});
