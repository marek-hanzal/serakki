import { expect, it } from "vitest";
import { readRuntimeInstancesFn } from "~/editor-board/fn/readRuntimeInstancesFn";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

it("retains held and terminal identities while distinguishing full Units, zero and absent capabilities", () => {
	const definition = editorTestConfig.items.water;
	const origin = {
		scope: "board",
		space: 0,
		position: {
			x: 0,
			y: 0,
		},
	};
	const runtime = RuntimeSchema.parse({
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: 0,
		templateUidBySpace: {},
		jobs: [],
		jobQueue: [],
		defaultLineByOwnerItemId: {},
		items: [
			{
				id: "full",
				revision: "r",
				item: {
					...definition,
					units: {
						amount: 5,
					},
				},
				location: origin,
			},
			{
				id: "held",
				revision: "r",
				item: definition,
				location: {
					scope: "input",
					ownerItemId: "full",
					lineUid: "line",
					inputIndex: 0,
				},
			},
			{
				id: "terminal",
				revision: "r",
				item: {
					...definition,
					units: {
						amount: 5,
					},
					lifetime: {
						durationMs: 1000,
					},
				},
				location: {
					scope: "terminal",
					origin,
				},
				remainingUnits: 0,
				schedule: {
					remainingDurationMs: 0,
				},
			},
		],
	});
	const result = readRuntimeInstancesFn(runtime, {
		itemIds: [
			"full",
			"held",
			"terminal",
			"gone",
			"gone",
		],
	});
	expect(result.missingItemIds).toEqual([
		"gone",
	]);
	expect(result.instances).toEqual([
		{
			itemId: "full",
			itemUid: "water",
			title: definition.title,
			location: origin,
			remainingUnits: 5,
			remainingDurationMs: null,
			termination: null,
		},
		{
			itemId: "held",
			itemUid: "water",
			title: definition.title,
			location: runtime.items[1]?.location,
			remainingUnits: null,
			remainingDurationMs: null,
			termination: null,
		},
		{
			itemId: "terminal",
			itemUid: "water",
			title: definition.title,
			location: {
				scope: "terminal",
				origin,
			},
			remainingUnits: 0,
			remainingDurationMs: 0,
			termination: {
				cause: "depleted",
				mode: "loose-kill",
			},
		},
	]);
	expect(
		readRuntimeInstancesFn(runtime, {
			itemIds: [
				"held",
				"gone",
			],
			space: 0,
		}),
	).toEqual({
		instances: [],
		missingItemIds: [
			"gone",
		],
	});
	expect(
		readRuntimeInstancesFn(runtime, {
			space: 0,
			itemUid: "water",
		}).instances.map((item) => item.itemId),
	).toEqual([
		"full",
	]);
	expect(
		readRuntimeInstancesFn(runtime, {
			itemUid: "other",
		}).instances,
	).toEqual([]);
});
