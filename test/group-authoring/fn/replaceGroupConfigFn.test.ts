import { expect, it } from "vitest";
import { replaceGroupConfigFn } from "~/group-authoring/fn/replaceGroupConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("replaces only the Group's membership over fresh Items and keeps an empty Group independently", () => {
	const seed = Object.values(studioTestConfig.items)[0];
	const config = {
		...studioTestConfig,
		groups: [
			{
				uid: "group",
				title: "Before",
			},
			{
				uid: "other",
				title: "Other",
			},
		],
		items: {
			first: {
				...seed,
				uid: "first",
				title: "Fresh name",
				groups: [
					"group",
					"other",
				],
			},
			second: {
				...seed,
				uid: "second",
				groups: [
					"other",
				],
			},
		},
	};
	const result = replaceGroupConfigFn({
		config,
		groupUid: "group",
		replacement: {
			uid: "group",
			title: "After",
			memberUids: [
				"second",
			],
		},
	});
	if (!result.success) throw new Error(result.message);
	expect(result.config.groups).toEqual([
		{
			uid: "group",
			title: "After",
		},
		{
			uid: "other",
			title: "Other",
		},
	]);
	expect(result.config.items.first.title).toBe("Fresh name");
	expect(result.config.items.first.groups).toEqual([
		"other",
	]);
	expect(result.config.items.second.groups).toEqual([
		"other",
		"group",
	]);
	expect(config.items.first.groups).toEqual([
		"group",
		"other",
	]);
	const empty = replaceGroupConfigFn({
		config: result.config,
		groupUid: "group",
		replacement: {
			uid: "group",
			title: "After",
			memberUids: [],
		},
	});
	if (!empty.success) throw new Error(empty.message);
	expect(empty.config.groups).toEqual(result.config.groups);
	expect(empty.config.items.second.groups).toEqual([
		"other",
	]);
});

it("rejects deleted selected members instead of silently dropping edits and removes all memberships on Group deletion", () => {
	const seed = Object.values(studioTestConfig.items)[0];
	const config = {
		...studioTestConfig,
		groups: [
			{
				uid: "group",
				title: "Group",
			},
		],
		items: {
			first: {
				...seed,
				uid: "first",
				groups: [
					"group",
				],
			},
		},
	};
	const missing = replaceGroupConfigFn({
		config,
		groupUid: "group",
		replacement: {
			uid: "group",
			title: "Group",
			memberUids: [
				"deleted",
			],
		},
	});
	expect(missing).toEqual({
		success: false,
		message: "Item deleted no longer exists. Group membership changes were not saved.",
	});
	expect(config.items.first.groups).toEqual([
		"group",
	]);
	const removed = replaceGroupConfigFn({
		config,
		groupUid: "group",
		replacement: undefined,
	});
	if (!removed.success) throw new Error(removed.message);
	expect(removed.config.groups).toEqual([]);
	expect(removed.config.items.first.groups).toBeUndefined();
});
