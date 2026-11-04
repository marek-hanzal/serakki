import { describe, expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { applyProjectFormDraftFn } from "~/project-authoring/fn/applyProjectFormDraftFn";
import { readProjectFormValuesFn } from "~/project-authoring/fn/readProjectFormValuesFn";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

describe("applyProjectFormDraftFn", () => {
	it("confirmed Project save preserves external edits outside the authored field and identity delta", () => {
		const baseline = readProjectFormValuesFn(boardSpaceProject);
		const draft = structuredClone(baseline);
		draft.title = "Local title";
		draft.board.width = 7;
		draft.avatars["avatar-01"] = "local-avatar";
		draft.start.currentSpaceUid = "second";
		draft.start.time = 360;
		draft.spaces = draft.spaces.map((template) =>
			template.uid === "first"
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
								itemUid: "water",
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
			board: {
				width: 8,
				height: 9,
			},
		};
		canonical.resources = {
			hero: "agent-hero",
			icon: "agent-icon",
			"avatar-01": "agent-avatar-one",
			"avatar-02": "agent-avatar-two",
		};
		const water = canonical.items.water;
		if (water === undefined) throw new Error("Missing synthetic Water fixture");
		canonical.items.water = {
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
				title: `Agent ${template.uid}`,
				width: template.width + 1,
				height: template.height + 1,
				board: [
					{
						itemUid: "water",
						x: 0,
						y: 1,
					},
					...(template.uid === "second"
						? [
								{
									itemUid: "water",
									x: 1,
									y: 1,
								},
							]
						: []),
				],
			})),
			{
				conditions: [],
				lines: [],
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "third",
				title: "Agent added",
				width: 2,
				height: 2,
				board: [],
			},
		];
		canonical.start = {
			time: 720,
			currentSpaceUid: "third",
			initialSpaceUids: [
				"third",
				"second",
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
			board: {
				width: 7,
				height: 9,
			},
		});
		expect(result.config.resources).toEqual({
			hero: "agent-hero",
			icon: "agent-icon",
			"avatar-01": "local-avatar",
			"avatar-02": "agent-avatar-two",
		});
		expect(result.config.items.water?.title).toBe("Agent item");
		expect(result.config.spaces).toEqual([
			{
				conditions: [],
				lines: [],
				atmosphereUid: "atmosphere:default",
				mask: [
					{
						x: 2,
						y: 1,
					},
				],
				uid: "first",
				title: "Agent first",
				width: 4,
				height: 4,
				board: [
					{
						itemUid: "water",
						x: 2,
						y: 2,
					},
				],
			},
			{
				conditions: [],
				lines: [],
				atmosphereUid: "atmosphere:default",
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
				uid: "second",
				title: "Local template",
				width: 5,
				height: 3,
				board: [
					{
						itemUid: "water",
						x: 0,
						y: 1,
					},
				],
			},
			{
				conditions: [],
				lines: [],
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "third",
				title: "Agent added",
				width: 2,
				height: 2,
				board: [],
			},
		]);
		expect(result.config.start).toEqual({
			time: 360,
			currentSpaceUid: "second",
			initialSpaceUids: [
				"third",
				"second",
			],
		});
		expect(readProjectFormValuesFn(boardSpaceProject)).toEqual(baseline);
		expect(serializeGameConfigFn(project.config)).toEqual(canonical);
	});

	it("applies local collection additions and removals by identity while preserving external peers", () => {
		const baseline = readProjectFormValuesFn(boardSpaceProject);
		const draft = structuredClone(baseline);
		draft.spaces = [
			...draft.spaces.filter(({ uid }) => uid !== "first"),
			{
				conditions: [],
				lines: [],
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "local",
				title: "Local added",
				width: 2,
				height: 2,
				board: [],
			},
		];
		draft.start.initialSpaceUids = [
			...draft.start.initialSpaceUids.filter((uid) => uid !== "first"),
			"local",
		];
		const canonical = serializeGameConfigFn(boardSpaceProject.config);
		canonical.resources.icon = "external-icon";
		draft.icon = "local-icon";
		canonical.spaces = [
			...(canonical.spaces ?? []),
			{
				conditions: [],
				lines: [],
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "agent",
				title: "Agent added",
				width: 2,
				height: 2,
				board: [],
			},
		];
		canonical.start.initialSpaceUids.push("agent");

		const result = applyProjectFormDraftFn(
			{
				config: prepareGameConfigFn(canonical),
			},
			draft,
			baseline,
		);

		expect(result.config.resources.icon).toBe("local-icon");
		expect(result.config.spaces?.map(({ uid }) => uid)).toEqual([
			"second",
			"agent",
			"local",
		]);
		expect(result.config.start.initialSpaceUids).toEqual([
			"second",
			"agent",
			"local",
		]);
	});

	it("clears an authored icon without disturbing the latest canonical roles", () => {
		const canonical = serializeGameConfigFn(boardSpaceProject.config);
		canonical.resources.icon = "previous-icon";
		const baseline = readProjectFormValuesFn({
			config: prepareGameConfigFn(canonical),
		});
		canonical.resources.hero = "external-hero";
		const result = applyProjectFormDraftFn(
			{
				config: prepareGameConfigFn(canonical),
			},
			{
				...baseline,
				icon: "",
			},
			baseline,
		);
		expect(result.config.resources).toEqual({
			hero: "external-hero",
		});
	});

	it("reports deleted locally changed identities without recreating them or unchanged deleted peers", () => {
		const baseline = readProjectFormValuesFn(boardSpaceProject);
		const draft = structuredClone(baseline);
		draft.spaces = draft.spaces.map((template) =>
			template.uid === "first"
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
			"first",
		]);
		expect(result.config.spaces).toEqual([]);
		expect(result.config.start.initialSpaceUids).toEqual([]);
	});
});
