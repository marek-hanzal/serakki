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
		draft.start.currentSpace = 1;
		draft.start.time = 360;
		draft.templates = draft.templates.map((template) =>
			template.uid === "first"
				? {
						...template,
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
		canonical.templates = [
			...(canonical.templates ?? []).map((template) => ({
				...template,
				title: `Agent ${template.uid}`,
				width: template.width + 1,
				height: template.height + 1,
				board: [
					{
						itemUid: "water",
						x: 0,
						y: 1,
					},
				],
			})),
			{
				atmosphereUid: "atmosphere:default",
				uid: "third",
				title: "Agent added",
				width: 2,
				height: 2,
				board: [],
			},
		];
		canonical.start = {
			time: 720,
			currentSpace: 2,
			spaces: [
				{
					space: 0,
					templateUid: "third",
				},
				{
					space: 1,
					templateUid: "second",
				},
				{
					space: 2,
					templateUid: "third",
				},
			],
		};
		const project = {
			config: prepareGameConfigFn(canonical),
		};

		const result = applyProjectFormDraftFn(project, draft, baseline);

		expect(result.missingTemplateUids).toEqual([]);
		expect(result.missingStartSpaces).toEqual([]);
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
		expect(result.config.templates).toEqual([
			{
				atmosphereUid: "atmosphere:default",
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
				atmosphereUid: "atmosphere:default",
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
				atmosphereUid: "atmosphere:default",
				uid: "third",
				title: "Agent added",
				width: 2,
				height: 2,
				board: [],
			},
		]);
		expect(result.config.start).toEqual({
			time: 360,
			currentSpace: 1,
			spaces: canonical.start.spaces,
		});
		expect(readProjectFormValuesFn(boardSpaceProject)).toEqual(baseline);
		expect(serializeGameConfigFn(project.config)).toEqual(canonical);
	});

	it("applies local collection additions and removals by identity while preserving external peers", () => {
		const baseline = readProjectFormValuesFn(boardSpaceProject);
		const draft = structuredClone(baseline);
		draft.templates = [
			...draft.templates.filter(({ uid }) => uid !== "first"),
			{
				atmosphereUid: "atmosphere:default",
				uid: "local",
				title: "Local added",
				width: 2,
				height: 2,
				board: [],
			},
		];
		draft.start.spaces = [
			...draft.start.spaces.filter(({ space }) => space !== 0),
			{
				space: 3,
				templateUid: "local",
			},
		];
		const canonical = serializeGameConfigFn(boardSpaceProject.config);
		canonical.resources.icon = "external-icon";
		draft.icon = "local-icon";
		canonical.templates = [
			...(canonical.templates ?? []),
			{
				atmosphereUid: "atmosphere:default",
				uid: "agent",
				title: "Agent added",
				width: 2,
				height: 2,
				board: [],
			},
		];
		canonical.start.spaces.push({
			space: 2,
			templateUid: "agent",
		});

		const result = applyProjectFormDraftFn(
			{
				config: prepareGameConfigFn(canonical),
			},
			draft,
			baseline,
		);

		expect(result.config.resources.icon).toBe("local-icon");
		expect(result.config.templates?.map(({ uid }) => uid)).toEqual([
			"second",
			"agent",
			"local",
		]);
		expect(result.config.start.spaces).toEqual([
			{
				space: 1,
				templateUid: "second",
			},
			{
				space: 2,
				templateUid: "agent",
			},
			{
				space: 3,
				templateUid: "local",
			},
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
		draft.templates = draft.templates.map((template) =>
			template.uid === "first"
				? {
						...template,
						board: [],
					}
				: template,
		);
		draft.start.spaces = draft.start.spaces.map((entry) =>
			entry.space === 0
				? {
						...entry,
						templateUid: "second",
					}
				: entry,
		);
		const canonical = serializeGameConfigFn(boardSpaceProject.config);
		canonical.templates = [];
		canonical.start.spaces = [];

		const result = applyProjectFormDraftFn(
			{
				config: prepareGameConfigFn(canonical),
			},
			draft,
			baseline,
		);

		expect(result.missingTemplateUids).toEqual([
			"first",
		]);
		expect(result.missingStartSpaces).toEqual([
			0,
		]);
		expect(result.config.templates).toEqual([]);
		expect(result.config.start.spaces).toEqual([]);
	});
});
