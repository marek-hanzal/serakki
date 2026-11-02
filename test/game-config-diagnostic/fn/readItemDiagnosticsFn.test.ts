import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readItemDiagnosticsFn } from "~/game-config-diagnostic/fn/readItemDiagnosticsFn";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it("keeps Production payment advice on exact Counter namespaces and live gates, retaining boolean and query uncertainty", () => {
	const base = createJobTestConfig();
	const self = {
		type: "self",
	} as const;
	const queryFn = (itemUid: string, distance: "close" | "near" | "near-close") => ({
		type: "query" as const,
		query: {
			selector: {
				type: "item" as const,
				itemUid,
			},
			distance,
		},
	});
	const counter = {
		uid: "energy",
		title: "Energy",
		initial: 1,
		min: 0,
		max: 10,
	};
	const ruleSetFn = (
		uid: string,
		target: typeof self | ReturnType<typeof queryFn>,
		maximum = false,
		not = false,
	) => ({
		uid,
		title: uid,
		rules: [
			{
				type: "counter",
				target,
				counterUid: "energy",
				...(maximum
					? {
							max: 0,
						}
					: {
							min: 0,
							minInclusive: false,
						}),
				not,
			},
		],
	});
	const rows = [
		{
			uid: "paid",
			enable: "balance",
			disable: "condition:never",
			payer: self,
		},
		{
			uid: "visibility",
			enable: "condition:always",
			disable: "condition:never",
			payer: self,
		},
		{
			uid: "unrelated",
			enable: "other",
			disable: "condition:never",
			payer: self,
		},
		{
			uid: "query",
			enable: "other",
			disable: "condition:never",
			payer: queryFn("water", "close"),
		},
		{
			uid: "disjoint",
			enable: "distant",
			disable: "condition:never",
			payer: queryFn("water", "close"),
		},
		{
			uid: "not",
			enable: "not-empty",
			disable: "condition:never",
			payer: self,
		},
		{
			uid: "veto",
			enable: "condition:always",
			disable: "empty",
			payer: self,
		},
		{
			uid: "double-not",
			enable: "double-not",
			disable: "condition:never",
			payer: self,
		},
		{
			uid: "harmless-decrease",
			enable: "empty",
			disable: "condition:never",
			payer: self,
		},
	];
	const item = ItemSchema.parse({
		...base.items.forge,
		counters: [
			counter,
		],
		ruleSets: [
			...base.items.forge.ruleSets,
			ruleSetFn("positive", self),
			ruleSetFn("other", queryFn("water", "near-close")),
			ruleSetFn("distant", queryFn("water", "near")),
			ruleSetFn("empty", self, true),
			ruleSetFn("negative", self, false, true),
		],
		conditions: [
			...base.items.forge.conditions,
			{
				uid: "balance",
				title: "Balance or alternate",
				ruleSets: [
					{
						ruleSetUid: "positive",
					},
					{
						ruleSetUid: "positive",
					},
					{
						ruleSetUid: "ruleset:never",
						not: true,
					},
				],
			},
			{
				uid: "other",
				title: "Other Item balance",
				ruleSets: [
					{
						ruleSetUid: "other",
					},
				],
			},
			{
				uid: "distant",
				title: "Distant balance",
				ruleSets: [
					{
						ruleSetUid: "distant",
					},
				],
			},
			{
				uid: "empty",
				title: "Empty",
				ruleSets: [
					{
						ruleSetUid: "empty",
					},
				],
			},
			{
				uid: "not-empty",
				title: "Not empty",
				ruleSets: [
					{
						ruleSetUid: "empty",
						not: true,
					},
				],
			},
			{
				uid: "double-not",
				title: "Double NOT",
				ruleSets: [
					{
						ruleSetUid: "negative",
						not: true,
					},
				],
			},
		],
		lines: rows.map((row) => ({
			uid: row.uid,
			title: row.uid,
			enable: row.enable,
			disable: row.disable,
			input: [
				{
					type: "counter",
					counterUid: "energy",
					target: row.payer,
					cost: 1,
				},
			],
		})),
		production: {
			maxQueueSize: 1,
			lines: [
				...rows.map((row) => ({
					uid: `use:${row.uid}`,
					lineUid: row.uid,
					runtimeMs: 1000,
					show: "balance",
					hide: "condition:never",
				})),
				{
					uid: "second-use",
					lineUid: "paid",
					runtimeMs: 2000,
					show: "condition:always",
					hide: "condition:never",
				},
			],
		},
	});
	const config = prepareGameConfigFn({
		...base,
		items: {
			...base.items,
			forge: item,
			water: {
				...base.items.water,
				counters: [
					counter,
				],
			},
		},
	});
	const before = JSON.stringify([
		...config.itemById,
	]);
	const report = readItemDiagnosticsFn({
		config,
		projectId: "project",
		revision: 7,
		itemUid: item.uid,
	});
	expect(report?.findings.map(({ id }) => id)).toEqual([
		"production:payment-live-gate/forge/second-use/0/enable",
		"production:payment-live-gate/forge/use:double-not/0/enable",
		"production:payment-live-gate/forge/use:not/0/enable",
		"production:payment-live-gate/forge/use:paid/0/enable",
		"production:payment-live-gate/forge/use:query/0/enable",
		"production:payment-live-gate/forge/use:veto/0/disable",
	]);
	const paid = report?.findings.find(({ id }) => id.includes("/use:paid/"));
	expect(paid?.sources.filter(({ section }) => section === "rulesets")).toHaveLength(1);
	expect(paid?.sources.map(({ path }) => path)).toContain("/items/forge/lines/0/input/0");
	expect(paid?.sources.map(({ path }) => path)).toContain("/items/forge/ruleSets/2/rules/0");
	expect(paid?.evidence).toContain("Exact self dependency");
	expect(paid?.evidence).toContain("does not prove");
	expect(report?.findings.find(({ id }) => id.includes("/use:query/"))?.evidence).toContain(
		"Possible payer overlap",
	);
	expect(report?.findings.every(({ severity }) => severity === "warning")).toBe(true);
	expect(
		readItemDiagnosticsFn({
			config,
			projectId: "project",
			revision: 7,
			itemUid: item.uid,
		}),
	).toEqual(report);
	expect(
		JSON.stringify([
			...config.itemById,
		]),
	).toBe(before);
	const immediate = prepareGameConfigFn({
		...base,
		items: {
			...base.items,
			forge: {
				...item,
				production: undefined,
				reactions: [
					{
						uid: "reaction",
						title: "Immediate",
						conditionUid: "balance",
						lines: [
							{
								lineUid: "paid",
								weight: 1,
							},
						],
					},
				],
			},
		},
	});
	expect(
		readItemDiagnosticsFn({
			config: immediate,
			projectId: "project",
			revision: 8,
			itemUid: item.uid,
		})?.findings,
	).toEqual([]);
});

it("uses canonical bounds for linked-Condition and combined witnesses without claiming activation reachability or warning on valid bound changes", () => {
	const base = createJobTestConfig();
	const counterFn = (uid: string, influences: InfluenceSchema.Type[]) => ({
		uid,
		title: uid,
		initial: 0,
		min: 0,
		max: 10,
		influences,
	});
	const influenceFn = (
		uid: string,
		conditionUid: string,
		bound: "min" | "max",
		adjust: number,
	): InfluenceSchema.Type => ({
		uid,
		title: uid,
		conditionUid,
		modifier: {
			type: "counter-adjustment",
			bound,
			adjust,
		},
	});
	const item = ItemSchema.parse({
		...base.items.forge,
		ruleSets: [
			...base.items.forge.ruleSets,
			{
				uid: "night",
				title: "Night",
				rules: [
					{
						type: "time",
						min: 0,
						max: 100,
					},
				],
			},
		],
		conditions: [
			...base.items.forge.conditions,
			{
				uid: "night",
				title: "Night",
				ruleSets: [
					{
						ruleSetUid: "night",
					},
				],
			},
			{
				uid: "day",
				title: "Not Night",
				ruleSets: [
					{
						ruleSetUid: "night",
						not: true,
					},
				],
			},
		],
		counters: [
			counterFn("hazard", [
				influenceFn("bad", "night", "min", 11),
			]),
			counterFn("control", [
				influenceFn("safe", "night", "min", 2),
			]),
			counterFn("combined", [
				influenceFn("first", "night", "min", 6),
				influenceFn("second", "day", "min", 6),
			]),
			counterFn("linked", [
				influenceFn("bad", "night", "min", 11),
				influenceFn("protect", "night", "max", 11),
			]),
		],
	});
	const config = prepareGameConfigFn({
		...base,
		items: {
			...base.items,
			forge: item,
		},
	});
	const report = readItemDiagnosticsFn({
		config,
		projectId: "project",
		revision: 1,
		itemUid: "forge",
	});
	expect(report?.findings.map(({ id }) => id)).toEqual([
		"counter:invalid-bound-scenario/forge/combined/day/night",
		"counter:invalid-bound-scenario/forge/hazard/night",
	]);
	expect(
		report?.findings.every(({ evidence }) => evidence.includes("assignment impossible")),
	).toBe(true);
	expect(
		report?.findings[0]?.sources.filter(({ path }) => path.includes("/influences/")),
	).toEqual([
		expect.objectContaining({
			section: "counters",
			definitionUid: "combined",
			path: "/items/forge/counters/2/influences/0",
		}),
		expect.objectContaining({
			section: "counters",
			definitionUid: "combined",
			path: "/items/forge/counters/2/influences/1",
		}),
	]);
	expect(report?.coverage.join(" ")).toContain("Other activation combinations");
	const changed = prepareGameConfigFn({
		...base,
		items: {
			...base.items,
			forge: {
				...item,
				title: "Same revision, different content",
			},
		},
	});
	expect(
		readItemDiagnosticsFn({
			config: changed,
			projectId: "project",
			revision: 1,
			itemUid: "forge",
		})?.snapshotId,
	).not.toBe(report?.snapshotId);
});
