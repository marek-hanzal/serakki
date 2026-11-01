import { expect, it } from "vitest";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readSpaceAuthoringIssuesFn } from "~/space-authoring/fn/readSpaceAuthoringIssuesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";

it("validates the addressed Space's exact local references without blocking an unfinished peer", () => {
	const candidate = SpaceSchema.parse({
		uid: "authored",
		title: "Authored",
		atmosphereUid: "atmosphere:default",
		width: 3,
		height: 3,
		board: [],
		ruleSets: constantConditions.ruleSets,
		conditions: constantConditions.conditions,
		lines: [
			{
				uid: "line:authored",
				title: "Line",
				...constantLineConditions,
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
				enable: "not-finished",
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
					enable: "missing-condition",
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
				"enable",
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
