import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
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
	const queryFn = (itemUid: string, distance: "close" | "any") => ({
		type: "query" as const,
		itemUid,
		distance,
	});
	const counter = {
		uid: "energy",
		title: "Energy",
		initial: 1,
		min: 0,
		max: 10,
	};
	const ruleSetFn = (uid: string, maximum = false, not = false) => ({
		type: "group" as const,
		operator: "and" as const,
		uid,
		title: uid,
		not: false,
		children: [
			{
				type: "counter",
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
			available: "balance",
			payer: queryFn("water", "any"),
		},
		{
			uid: "query",
			available: "balance",
			payer: queryFn("forge", "any"),
		},
		{
			uid: "disjoint",
			available: "balance",
			payer: queryFn("forge", "close"),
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
		(row): ProductionLineSchema.Type => ({
			uid: row.uid,
			runtimeMs: 0,
			ui: "default",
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
						ruleSetFn("positive"),
						ruleSetFn("positive:second"),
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
				uid: "empty",
				title: "Empty",
				root: ruleSetFn("empty", true),
			},
			{
				uid: "not-empty",
				title: "Not empty",
				root: {
					...ruleSetFn("not-empty", true),
					not: true,
				},
			},
			{
				uid: "double-not",
				title: "Double NOT",
				root: {
					...ruleSetFn("negative", false, true),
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
					runtimeMs: 1000,
					visible: "balance",
				})),
				{
					...lines[0],
					uid: "second-use",
					available: "balance",
					runtimeMs: 2000,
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
		base.items.forge.conditions.length,
		"root",
		"children",
		0,
		"children",
		0,
	]);
	expect(paid?.evidence).toContain("same runtime instance");
	expect(paid?.evidence).toContain("depends on the complete gate");
	expect(report?.findings.find(({ id }) => id.includes("/use:query/"))?.evidence).toContain(
		"payment query can select the producer",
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
						type: "roll",
						roll: [
							{
								chance: 0,
								outcome: [
									{
										type: "time",
										time: 0,
									},
								],
							},
						],
						available: "balance",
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

it("keeps static Counter bounds free of advice and binds reports to exact snapshot content", () => {
	const base = createJobTestConfig();
	const item = ItemSchema.parse({
		...base.items.forge,
		counters: [
			{
				uid: "energy",
				title: "Energy",
				initial: 0,
				min: 0,
				max: 10,
			},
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
	expect(report?.findings).toEqual([]);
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
