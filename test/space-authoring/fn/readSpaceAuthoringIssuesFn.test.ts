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
		lines: [
			{
				uid: "line:authored",
				title: "Line",
				input: [],
			},
		],
	});
	const peer = {
		...candidate,
		uid: "unfinished",
		lines: [
			{
				...candidate.lines[0],
				uid: "line:unfinished",
				available: "not-finished",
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
				lines: [
					{
						...candidate.lines[0],
						uid: peer.lines[0].uid,
					},
				],
			},
			config,
		),
	).toContainEqual(
		expect.objectContaining({
			path: [
				"lines",
				0,
				"uid",
			],
		}),
	);
	const issues = readSpaceAuthoringIssuesFn(
		{
			...candidate,
			lines: [
				{
					...candidate.lines[0],
					available: "missing-condition",
					input: [
						{
							type: "counter",
							target: {
								type: "query",
								query: {
									selector: {
										type: "item",
										itemUid: "water",
									},
									distance: "any",
								},
							},
							counterUid: "missing-counter",
							cost: 1,
						},
					],
				},
			],
			lifetime: {
				durationMs: 100,
				lines: [
					{
						lineUid: "missing-line",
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
				"lines",
				0,
				"available",
			],
			[
				"lines",
				0,
				"input",
				0,
				"counterUid",
			],
			[
				"lifetime",
				"lines",
				0,
				"lineUid",
			],
		]),
	);
});
