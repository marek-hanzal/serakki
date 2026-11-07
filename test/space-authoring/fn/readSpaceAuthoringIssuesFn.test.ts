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
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				type: "sequence",
				outcome: [],
			},
		],
	});

	const peer = SpaceSchema.parse({
		...candidate,
		uid: "unfinished",
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				type: "sequence",
				outcome: [],
				available: "not-finished",
			},
		],
	});
	const config = prepareGameConfigFn({
		...studioTestConfig,
		spaces: [
			...studioTestConfig.spaces,
			candidate,
			peer,
		],
	});
	expect(readSpaceAuthoringIssuesFn(candidate, config)).toEqual([]);
	const issues = readSpaceAuthoringIssuesFn(
		{
			...candidate,
			interval: [
				{
					uid: "phase",
					intervalMs: 100,
					type: "sequence",
					available: "missing-condition",
					outcome: [
						{
							type: "counter",
							target: {
								type: "query",
								itemUid: "water",
								distance: "any",
							},
							counterUid: "missing-counter",
							delta: 1,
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
				"available",
			],
			[
				"interval",
				0,
				"outcome",
				0,
				"counterUid",
			],
		]),
	);
});
