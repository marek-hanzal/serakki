import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphFlowEvidenceFn } from "~/graph/fn/readGraphFlowEvidenceFn";
import { readGraphOperationSummaryFn } from "~/graph/fn/readGraphOperationSummaryFn";
import { configFn, itemFn, lineFn, outputFn } from "./compileGraphFactsFn.test/fixtures";

it("keeps every group member and repeated occurrence without multiplying operations or result identities", () => {
	const selector = {
		type: "group",
		group: "Pigments",
	};
	const input = {
		type: "materials",
		query: {
			selector,
			distance: "close",
		},
		quantity: 1,
	};
	const config = configFn({
		A: itemFn("A", {
			conditions: [
				{
					uid: "condition:" + "members",
					title: "Members",
					ruleSets: [
						{
							uid: "members",
							title: "Members",
							rules: [
								{
									type: "range",
									min: 1,
									query: {
										selector,
										distance: "spaces",
									},
								},
								{
									type: "pattern",
									not: true,
									cells: [
										{
											dx: -1,
											dy: 0,
											expect: {
												type: "item",
												itemUid: "B",
											},
										},
										{
											dx: 1,
											dy: 0,
											expect: {
												type: "item",
												itemUid: "B",
											},
										},
										{
											dx: 0,
											dy: -1,
											expect: selector,
										},
										{
											dx: -1,
											dy: -1,
											expect: "empty",
										},
										{
											dx: 1,
											dy: -1,
											expect: "occupied",
										},
									],
								},
							],
							not: false,
						},
					],
				},
			],
			lines: [
				...[
					lineFn("L", {
						input: [
							input,
							input,
						],
						outcome: outputFn("D"),
					}),
				],
				{
					uid: "interaction-line:d3e8856d50dba86feb7e4110:target",
					title: "target Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "replace",
												itemUid: "D",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				},
				{
					uid: "interaction-line:d3e8856d50dba86feb7e4110:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				},
			],
			interactions: [
				{
					uid: "interaction:d3e8856d50dba86feb7e4110",
					on: "apply" as const,
					selector: selector,
					dragged: [
						{
							lineUid: "interaction-line:d3e8856d50dba86feb7e4110:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:d3e8856d50dba86feb7e4110:target",
							weight: 1,
						},
					],
				},
			],
		}),
		B: itemFn("B", {
			groups: [
				"Pigments",
				"Glass",
			],
		}),
		C: itemFn("C", {
			groups: [
				"Pigments",
			],
		}),
		D: itemFn("D"),
	});
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const inputs = facts.edges.filter(({ kind }) => kind === "line-material");
	expect(
		inputs
			.map(({ from, annotations }) => [
				from,
				annotations.inputIndex,
			])
			.sort(),
	).toEqual([
		[
			"item:B",
			0,
		],
		[
			"item:B",
			1,
		],
		[
			"item:C",
			0,
		],
		[
			"item:C",
			1,
		],
	]);
	expect(inputs.every(({ source }) => source.at(-1) === "group")).toBe(true);
	expect(
		inputs.every(
			({ annotations }) =>
				annotations.selector?.type === "group" && annotations.selector.group === "Pigments",
		),
	).toBe(true);
	expect(
		facts.edges
			.filter(
				({ kind, annotations }) =>
					kind === "rule-reference" && annotations.patternCell === undefined,
			)
			.map(({ to }) => to),
	).toEqual([
		"item:B",
		"item:C",
	]);
	const patternReferences = facts.edges.filter(
		({ annotations }) => annotations.patternCell !== undefined,
	);
	expect(
		patternReferences.map(({ to, source, annotations }) => ({
			to,
			source: source.join("."),
			dx: annotations.patternCell?.dx,
			dy: annotations.patternCell?.dy,
		})),
	).toEqual([
		{
			to: "item:B",
			source: "items.A.conditions.0.ruleSets.0.rules.1.cells.0.expect.itemUid",
			dx: -1,
			dy: 0,
		},
		{
			to: "item:B",
			source: "items.A.conditions.0.ruleSets.0.rules.1.cells.1.expect.itemUid",
			dx: 1,
			dy: 0,
		},
		{
			to: "item:B",
			source: "items.A.conditions.0.ruleSets.0.rules.1.cells.2.expect.group",
			dx: 0,
			dy: -1,
		},
		{
			to: "item:C",
			source: "items.A.conditions.0.ruleSets.0.rules.1.cells.2.expect.group",
			dx: 0,
			dy: -1,
		},
	]);
	for (const { annotations } of patternReferences) {
		expect(annotations).toMatchObject({
			not: true,
			boardLocal: true,
		});
		expect(annotations.patternCell?.expect).toEqual(annotations.selector);
	}
	const index = compileGraphOperationIndexFn(facts);
	const header = index.operations.find(({ operation }) => operation.kind === "interaction")!;
	expect(
		facts.edges
			.filter(
				({ kind, operationId }) =>
					kind === "interaction-selector" && operationId === header.operation.id,
			)
			.map(({ to }) => to),
	).toEqual([
		"item:B",
		"item:C",
	]);
	expect(facts.edges.filter(({ kind }) => kind === "replace-outcome")).toHaveLength(1);
	expect(new Set(facts.edges.map(({ id }) => id)).size).toBe(facts.edges.length);
	expect(index.operations).toHaveLength(4);
	expect(header.sources.map(({ node }) => node)).toEqual([
		"item:A",
		"item:B",
		"item:C",
	]);
	expect(header.outputs).toEqual([]);
	expect(
		index.participants
			.filter(
				({ operationId, role }) => operationId === header.operation.id && role === "source",
			)
			.map(({ nodeId }) => nodeId),
	).toEqual([
		"item:A",
	]);
	expect(readGraphOperationSummaryFn(header.operation, "A")).toMatchObject({
		targetGroup: "Pigments",
		on: "apply",
	});
	const targetLine = index.operations.find(
		({ operation }) =>
			operation.kind === "line" &&
			operation.execution?.type === "interaction" &&
			operation.execution.interactionBranch === "target",
	)!;
	expect(targetLine.operation).toMatchObject({
		selfItemUids: [
			"B",
			"C",
		],
	});
	expect(targetLine.outputs.map(({ to }) => to)).toEqual([
		"item:D",
	]);
	const line = index.operations.find(
		({ operation }) => operation.kind === "line" && operation.data.uid === "L",
	)!;
	expect(line.outputs).toHaveLength(1);
	expect(
		index.participants.filter(
			({ operationId, role }) => operationId === line.operation.id && role === "input",
		),
	).toHaveLength(4);
	const evidence = readGraphFlowEvidenceFn(
		targetLine.operation,
		targetLine.outputs[0]!,
		"target",
		[
			"item:A",
			"item:B",
			"item:C",
		],
		index.nodes,
	);
	expect(evidence.facts.join("\n")).toContain("Interaction branch=target");
	config.items.B!.groups!.reverse();
	const reordered = compileGraphFactsFn(prepareGameConfigFn(config));
	expect(reordered.edges.map(({ id }) => id)).toEqual(facts.edges.map(({ id }) => id));
	const anyConfig = structuredClone(config);
	const receiving = anyConfig.items.A!.interactions![0]!;
	receiving.on = "receive";
	receiving.selector = {
		type: "any",
	};
	const anyFacts = compileGraphFactsFn(prepareGameConfigFn(anyConfig));
	const anyIndex = compileGraphOperationIndexFn(anyFacts);
	const receive = anyIndex.operations.find(({ operation }) => operation.kind === "interaction")!;
	const incoming = anyFacts.edges.filter(
		({ kind, operationId }) =>
			kind === "interaction-selector" && operationId === receive.operation.id,
	);
	expect(
		incoming.map(({ from, to }) => [
			from,
			to,
		]),
	).toEqual(
		[
			"A",
			"B",
			"C",
			"D",
		].map((uid) => [
			`item:${uid}`,
			"item:A",
		]),
	);
	expect(
		incoming.every(
			({ source, annotations }) =>
				source.at(-1) === "selector" &&
				annotations.role === "source" &&
				annotations.selector?.type === "any",
		),
	).toBe(true);
	expect(new Set(anyFacts.edges.map(({ id }) => id)).size).toBe(anyFacts.edges.length);
	expect(anyIndex.operations).toHaveLength(index.operations.length);
	expect(
		anyIndex.participants
			.filter(
				({ operationId, role }) =>
					operationId === receive.operation.id && role === "target",
			)
			.map(({ nodeId }) => nodeId),
	).toEqual([
		"item:A",
	]);
	expect(receive.sources.filter(({ role }) => role === "source").map(({ node }) => node)).toEqual(
		[
			"item:B",
			"item:C",
			"item:D",
		],
	);
	expect(readGraphOperationSummaryFn(receive.operation, "A")).toMatchObject({
		on: "receive",
		selectorType: "any",
	});
	const dragged = anyFacts.operations.find(
		(operation) =>
			operation.kind === "line" &&
			operation.execution?.type === "interaction" &&
			operation.execution.interactionBranch === "dragged",
	);
	expect(dragged).toMatchObject({
		selfItemUids: [
			"A",
			"B",
			"C",
			"D",
		],
	});
});
