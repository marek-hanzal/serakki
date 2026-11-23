import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { describe, expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { applyProjectFormDraftFn } from "~studio/project-authoring/fn/applyProjectFormDraftFn";
import { readProjectFormValuesFn } from "~studio/project-authoring/fn/readProjectFormValuesFn";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

describe("applyProjectFormDraftFn", () => {
	it("confirmed Project save preserves external edits outside the authored field delta", () => {
		const baseline = readProjectFormValuesFn(boardSpaceProject);
		const draft = structuredClone(baseline);
		draft.title = "Local title";
		draft.defaultSpaceSize.width = 7;
		draft.start.currentSpaceUid = U.second;
		draft.start.timeOfDayMs = 21_600_000;
		const canonical = serializeGameConfigFn(boardSpaceProject.config);
		canonical.meta = {
			...canonical.meta,
			id: "agent-id",
			title: "Agent title",
			introduction: "Agent introduction",
			defaultSpaceSize: {
				width: 8,
				height: 9,
			},
		};
		canonical.resources = {
			icon: 7003,
		};
		const water = canonical.items[U.water];
		if (water === undefined) throw new Error("Missing synthetic Water fixture");
		canonical.items[U.water] = {
			...water,
			title: "Agent item",
		};
		canonical.spaces = [
			...(canonical.spaces ?? []),
			{
				atmosphereUid: U.atmosphere,
				mask: [],
				uid: U.third,
				title: "Agent added",
				width: 2,
				height: 2,
				board: [],
			},
		];
		canonical.start = {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.third,
			initialSpaceUids: [
				U.third,
				U.second,
			],
		};
		const project = {
			config: prepareGameConfigFn(canonical),
		};

		const config = applyProjectFormDraftFn(project, draft, baseline);

		expect(config.meta).toMatchObject({
			id: "agent-id",
			title: "Local title",
			introduction: "Agent introduction",
			defaultSpaceSize: {
				width: 7,
				height: 9,
			},
		});
		expect(config.resources).toEqual({
			icon: 7003,
		});
		expect(config.items[U.water]?.title).toBe("Agent item");
		expect(config.spaces).toEqual(canonical.spaces);
		expect(config.start).toEqual({
			timeOfDayMs: 21_600_000,
			currentSpaceUid: U.second,
			initialSpaceUids: [
				U.third,
				U.second,
			],
		});
		expect(readProjectFormValuesFn(boardSpaceProject)).toEqual(baseline);
		expect(serializeGameConfigFn(project.config)).toEqual(canonical);
	});

	it("clears an authored icon without disturbing the latest canonical config", () => {
		const canonical = serializeGameConfigFn(boardSpaceProject.config);
		canonical.resources.icon = 7008;
		const baseline = readProjectFormValuesFn({
			config: prepareGameConfigFn(canonical),
		});
		canonical.counters = [
			{
				uid: 7010,
				title: "External Health",
			},
		];
		const config = applyProjectFormDraftFn(
			{
				config: prepareGameConfigFn(canonical),
			},
			{
				...baseline,
				icon: 0,
			},
			baseline,
		);
		expect(config.counters).toEqual(canonical.counters);
		expect(config.resources).toEqual({});
	});
});
