import type { LineSchema } from "~/production-line/schema/LineSchema";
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
		itemUid,
		distance,
	});
	const counter = {
		uid: "energy",
		title: "Energy",
		initial: 1,
		min: {
			base: 0,
		},
		max: {
			base: 10,
		},
	};
	const ruleSetFn = (
		uid: string,
		target: typeof self | ReturnType<typeof queryFn>,
		maximum = false,
		not = false,
	) => ({
		type: "group" as const,
		operator: "and" as const,
		uid,
		title: uid,
		not: false,
		children: [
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
			available: "balance",
			payer: self,
		},
		{
			uid: "visibility",
			payer: self,
		},
		{
			uid: "unrelated",
			available: "other",
			payer: self,
		},
		{
			uid: "query",
			available: "other",
			payer: queryFn("water", "close"),
		},
		{
			uid: "disjoint",
			available: "distant",
			payer: queryFn("water", "close"),
		},
		{
			uid: "not",
			available: "not-empty",
			payer: self,
		},
		{
			uid: "veto",
			available: "not-empty",
			payer: self,
		},
		{
			uid: "double-not",
			available: "double-not",
			payer: self,
		},
		{
			uid: "harmless-decrease",
			available: "empty",
			payer: self,
		},
	];
	const lines = rows.map(
		(row): LineSchema.Type => ({
			uid: row.uid,
			title: row.uid,
			input: [
				{
					type: "counter",
					counterUid: "energy",
					target: row.payer,
					cost: 1,
				},
			],
		}),
	);
	const item = ItemSchema.parse({
		...base.items.forge,
		counters: [
			counter,
		],
		conditions: [
			...base.items.forge.conditions,
			{
				uid: "balance",
				title: "Balance or alternate",
				root: {
					type: "group",
					uid: "balance" + ":alternatives",
					title: "",
					operator: "or",
					children: [
						ruleSetFn("positive", self),
						ruleSetFn("positive:second", self),
						{
							type: "group" as const,
							operator: "and" as const,
							uid: "balance:otherwise",
							title: "Never",
							not: true,
							children: [
								{
									type: "time",
									min: 600,
									max: 900,
									not: false,
								},
							],
						},
					],
				},
			},
			{
				uid: "other",
				title: "Other Item balance",
				root: ruleSetFn("other", queryFn("water", "near-close")),
			},
			{
				uid: "distant",
				title: "Distant balance",
				root: ruleSetFn("distant", queryFn("water", "near")),
			},
			{
				uid: "empty",
				title: "Empty",
				root: ruleSetFn("empty", self, true),
			},
			{
				uid: "not-empty",
				title: "Not empty",
				root: {
					...ruleSetFn("not-empty", self, true),
					not: true,
				},
			},
			{
				uid: "double-not",
				title: "Double NOT",
				root: {
					...ruleSetFn("negative", self, false, true),
					not: true,
				},
			},
		],

		production: {
			maxQueueSize: 1,
			lines: [
				...rows.map((row, index) => ({
					...lines[index],
					uid: `use:${row.uid}`,
					available: row.available,
					runtimeMs: {
						base: 1000,
					},
					visible: "balance",
				})),
				{
					...lines[0],
					uid: "second-use",
					available: "balance",
					runtimeMs: {
						base: 2000,
					},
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
		"production:payment-live-gate/forge/second-use/0/available",
		"production:payment-live-gate/forge/use:double-not/0/available",
		"production:payment-live-gate/forge/use:not/0/available",
		"production:payment-live-gate/forge/use:paid/0/available",
		"production:payment-live-gate/forge/use:query/0/available",
		"production:payment-live-gate/forge/use:veto/0/available",
	]);
	const paid = report?.findings.find(({ id }) => id.includes("/use:paid/"));
	expect(paid?.sources.filter(({ section }) => section === "conditions")).toHaveLength(3);
	expect(paid?.sources.map(({ path }) => path)).toContainEqual([
		"items",
		"forge",
		"production",
		"lines",
		0,
		"input",
		0,
	]);
	expect(paid?.sources.map(({ path }) => path)).toContainEqual([
		"items",
		"forge",
		"conditions",
		2,
		"root",
		"children",
		0,
		"children",
		0,
	]);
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
								...lines[0],
								available: "balance",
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
	const counterFn = (
		uid: string,
		minimumInfluences: InfluenceSchema.Type[],
		maximumInfluences?: InfluenceSchema.Type[],
	) => ({
		uid,
		title: uid,
		initial: 0,
		min: {
			base: 0,
			influences: minimumInfluences,
		},
		max: {
			base: 10,
			influences: maximumInfluences,
		},
	});
	const influenceFn = (
		uid: string,
		conditionUid: string,
		adjust: number,
	): InfluenceSchema.Type => ({
		uid,
		title: uid,
		conditionUid,
		modifier: {
			type: "adjustment",
			adjust,
		},
	});
	const item = ItemSchema.parse({
		...base.items.forge,
		conditions: [
			...base.items.forge.conditions,
			{
				uid: "night",
				title: "Night",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "night",
					title: "Night",
					children: [
						{
							type: "time",
							min: 0,
							max: 100,
						},
					],
					not: false,
				},
			},
			{
				uid: "day",
				title: "Not Night",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "night:2:0",
					title: "Night",
					children: [
						{
							type: "time",
							min: 0,
							max: 100,
						},
					],
					not: true,
				},
			},
		],
		counters: [
			counterFn("hazard", [
				influenceFn("bad", "night", 11),
			]),
			counterFn("control", [
				influenceFn("safe", "night", 2),
			]),
			counterFn("combined", [
				influenceFn("first", "night", 6),
				influenceFn("second", "day", 6),
			]),
			counterFn(
				"linked",
				[
					influenceFn("bad", "night", 11),
				],
				[
					influenceFn("protect", "night", 11),
				],
			),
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
	expect(report?.findings[0]?.sources.filter(({ path }) => path.includes("influences"))).toEqual([
		expect.objectContaining({
			section: "counters",
			definitionUid: "combined",
			path: [
				"items",
				"forge",
				"counters",
				2,
				"min",
				"influences",
				0,
			],
		}),
		expect.objectContaining({
			section: "counters",
			definitionUid: "combined",
			path: [
				"items",
				"forge",
				"counters",
				2,
				"min",
				"influences",
				1,
			],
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
