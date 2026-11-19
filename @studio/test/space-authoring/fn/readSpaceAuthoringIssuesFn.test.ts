import { expect, it } from "vitest";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readSpaceAuthoringIssuesFn } from "~studio/space-authoring/fn/readSpaceAuthoringIssuesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("validates the addressed Space's exact local references without blocking an unfinished peer", () => {
	const candidate = SpaceSchema.parse({
		uid: 12005,
		title: "Authored",
		atmosphereUid: 301,
		width: 3,
		height: 3,
		board: [],
	});

	const peer = SpaceSchema.parse({
		...candidate,
		uid: 12006,
		atmosphereUid: 999991,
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
			atmosphereUid: 999992,
		},
		config,
	);
	expect(issues.map(({ path }) => path)).toEqual([
		[
			"atmosphereUid",
		],
	]);
});
