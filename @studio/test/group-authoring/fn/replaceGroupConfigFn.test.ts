const U = {
	group: 6001,
	other: 6002,
	first: 6101,
	second: 6102,
	deleted: 6199,
} as const;
import { expect, it } from "vitest";
import { replaceGroupConfigFn } from "~studio/group-authoring/fn/replaceGroupConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("replaces only the Group's membership over fresh Items and keeps an empty Group independently", () => {
	const seed = Object.values(studioTestConfig.items)[0];
	const config = {
		...studioTestConfig,
		groups: [
			{
				uid: U.group,
				title: "Before",
			},
			{
				uid: U.other,
				title: "Other",
			},
		],
		items: {
			[U.first]: {
				...seed,
				conditions: [],
				uid: U.first,
				title: "Fresh name",
				groups: [
					U.group,
					U.other,
				],
			},
			[U.second]: {
				...seed,
				conditions: [],
				uid: U.second,
				groups: [
					U.other,
				],
			},
		},
	};
	const result = replaceGroupConfigFn({
		config,
		groupUid: U.group,
		replacement: {
			uid: U.group,
			title: "After",
			memberUids: [
				U.second,
			],
		},
	});
	if (!result.success) throw new Error(result.message);
	expect(result.config.groups).toEqual([
		{
			uid: U.group,
			title: "After",
		},
		{
			uid: U.other,
			title: "Other",
		},
	]);
	expect(result.config.items[U.first].title).toBe("Fresh name");
	expect(result.config.items[U.first].groups).toEqual([
		U.other,
	]);
	expect(result.config.items[U.second].groups).toEqual([
		U.other,
		U.group,
	]);
	expect(config.items[U.first].groups).toEqual([
		U.group,
		U.other,
	]);
	const empty = replaceGroupConfigFn({
		config: result.config,
		groupUid: U.group,
		replacement: {
			uid: U.group,
			title: "After",
			memberUids: [],
		},
	});
	if (!empty.success) throw new Error(empty.message);
	expect(empty.config.groups).toEqual(result.config.groups);
	expect(empty.config.items[U.second].groups).toEqual([
		U.other,
	]);
});

it("rejects deleted selected members instead of silently dropping edits and removes all memberships on Group deletion", () => {
	const seed = Object.values(studioTestConfig.items)[0];
	const config = {
		...studioTestConfig,
		groups: [
			{
				uid: U.group,
				title: "Group",
			},
		],
		items: {
			[U.first]: {
				...seed,
				conditions: [],
				uid: U.first,
				groups: [
					U.group,
				],
			},
		},
	};
	const missing = replaceGroupConfigFn({
		config,
		groupUid: U.group,
		replacement: {
			uid: U.group,
			title: "Group",
			memberUids: [
				U.deleted,
			],
		},
	});
	expect(missing).toEqual({
		success: false,
		message: `Item ${U.deleted} no longer exists. Group membership changes were not saved.`,
	});
	expect(config.items[U.first].groups).toEqual([
		U.group,
	]);
	const removed = replaceGroupConfigFn({
		config,
		groupUid: U.group,
		replacement: undefined,
	});
	if (!removed.success) throw new Error(removed.message);
	expect(removed.config.groups).toEqual([]);
	expect(removed.config.items[U.first].groups).toBeUndefined();
});
