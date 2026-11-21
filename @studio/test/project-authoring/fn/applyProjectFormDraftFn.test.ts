// long-file: 330 lines; applyProjectFormDraftFn merge scenarios on one owner; each pins one external-edit preservation rule and the bulk is literal Space and template config.
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { describe, expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { applyProjectFormDraftFn } from "~studio/project-authoring/fn/applyProjectFormDraftFn";
import { readProjectFormValuesFn } from "~studio/project-authoring/fn/readProjectFormValuesFn";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

describe("applyProjectFormDraftFn", () => {
	it("confirmed Project save preserves external edits outside the authored field and identity delta", () => {
		const baseline = readProjectFormValuesFn(boardSpaceProject);
		const draft = structuredClone(baseline);
		draft.title = "Local title";
		draft.defaultSpaceSize.width = 7;
		draft.hero = 7001;
		draft.start.currentSpaceUid = U.second;
		draft.start.timeOfDayMs = 21_600_000;
		draft.spaces = draft.spaces.map((template) =>
			template.uid === U.initial
				? {
						...template,
						mask: [
							{
								x: 2,
								y: 1,
							},
						],
						board: [
							{
								itemUid: U.water,
								x: 2,
								y: 2,
							},
						],
					}
				: {
						...template,
						title: "Local template",
						mask: [
							{
								x: 1,
								y: 0,
							},
							{
								x: 1,
								y: 1,
							},
						],
					},
		);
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
			hero: 7002,
			icon: 7003,
		};
		const water = canonical.items[U.water];
		if (water === undefined) throw new Error("Missing synthetic Water fixture");
		canonical.items[U.water] = {
			...water,
			title: "Agent item",
		};
		canonical.spaces = [
			...(canonical.spaces ?? []).map((template) => ({
				...template,
				mask: [
					{
						x: 1,
						y: 0,
					},
				],
				title: `Agent ${template.title.toLowerCase()}`,
				width: template.width + 1,
				height: template.height + 1,
				board: [
					{
						itemUid: U.water,
						x: 0,
						y: 1,
					},
					...(template.uid === U.second
						? [
								{
									itemUid: U.water,
									x: 1,
									y: 1,
								},
							]
						: []),
				],
			})),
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

		const result = applyProjectFormDraftFn(project, draft, baseline);

		expect(result.missingSpaceUids).toEqual([]);
		expect(result.config.meta).toMatchObject({
			id: "agent-id",
			title: "Local title",
			introduction: "Agent introduction",
			defaultSpaceSize: {
				width: 7,
				height: 9,
			},
		});
		expect(result.config.resources).toEqual({
			hero: 7001,
			icon: 7003,
		});
		expect(result.config.items[U.water]?.title).toBe("Agent item");
		expect(result.config.spaces).toEqual([
			{
				atmosphereUid: U.atmosphere,
				mask: [
					{
						x: 2,
						y: 1,
					},
				],
				uid: U.initial,
				title: "Agent first",
				width: 4,
				height: 4,
				board: [
					{
						itemUid: U.water,
						x: 2,
						y: 2,
					},
				],
			},
			{
				atmosphereUid: U.atmosphere,
				mask: [
					{
						x: 1,
						y: 0,
					},
					{
						x: 1,
						y: 1,
					},
				],
				uid: U.second,
				title: "Local template",
				width: 5,
				height: 3,
				board: [
					{
						itemUid: U.water,
						x: 0,
						y: 1,
					},
				],
			},
			{
				atmosphereUid: U.atmosphere,
				mask: [],
				uid: U.third,
				title: "Agent added",
				width: 2,
				height: 2,
				board: [],
			},
		]);
		expect(result.config.start).toEqual({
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

	it("applies local collection additions and removals by identity while preserving external peers", () => {
		const baseline = readProjectFormValuesFn(boardSpaceProject);
		const draft = structuredClone(baseline);
		draft.spaces = [
			...draft.spaces.filter(({ uid }) => uid !== U.initial),
			{
				atmosphereUid: U.atmosphere,
				mask: [],
				uid: 7004,
				title: "Local added",
				width: 2,
				height: 2,
				board: [],
			},
		];
		draft.start.initialSpaceUids = [
			...draft.start.initialSpaceUids.filter((uid) => uid !== U.initial),
			7004,
		];
		const canonical = serializeGameConfigFn(boardSpaceProject.config);
		canonical.resources.icon = 7006;
		draft.icon = 7007;
		canonical.spaces = [
			...(canonical.spaces ?? []),
			{
				atmosphereUid: U.atmosphere,
				mask: [],
				uid: 7005,
				title: "Agent added",
				width: 2,
				height: 2,
				board: [],
			},
		];
		canonical.start.initialSpaceUids.push(7005);

		const result = applyProjectFormDraftFn(
			{
				config: prepareGameConfigFn(canonical),
			},
			draft,
			baseline,
		);

		expect(result.config.resources.icon).toBe(7007);
		expect(result.config.spaces?.map(({ uid }) => uid)).toEqual([
			U.second,
			7005,
			7004,
		]);
		expect(result.config.start.initialSpaceUids).toEqual([
			U.second,
			7005,
			7004,
		]);
	});

	it("clears an authored icon without disturbing the latest canonical roles", () => {
		const canonical = serializeGameConfigFn(boardSpaceProject.config);
		canonical.resources.icon = 7008;
		const baseline = readProjectFormValuesFn({
			config: prepareGameConfigFn(canonical),
		});
		canonical.resources.hero = 7009;
		canonical.counters = [
			{
				uid: 7010,
				title: "External Health",
			},
		];
		const result = applyProjectFormDraftFn(
			{
				config: prepareGameConfigFn(canonical),
			},
			{
				...baseline,
				icon: 0,
			},
			baseline,
		);
		expect(result.config.counters).toEqual(canonical.counters);
		expect(result.config.resources).toEqual({
			hero: 7009,
		});
	});

	it("reports deleted locally changed identities without recreating them or unchanged deleted peers", () => {
		const baseline = readProjectFormValuesFn(boardSpaceProject);
		const draft = structuredClone(baseline);
		draft.spaces = draft.spaces.map((template) =>
			template.uid === U.initial
				? {
						...template,
						mask: [
							{
								x: 1,
								y: 0,
							},
						],
					}
				: template,
		);

		const canonical = serializeGameConfigFn(boardSpaceProject.config);
		canonical.spaces = [];
		canonical.start.initialSpaceUids = [];

		const result = applyProjectFormDraftFn(
			{
				config: prepareGameConfigFn(canonical),
			},
			draft,
			baseline,
		);

		expect(result.missingSpaceUids).toEqual([
			U.initial,
		]);
		expect(result.config.spaces).toEqual([]);
		expect(result.config.start.initialSpaceUids).toEqual([]);
	});
});
