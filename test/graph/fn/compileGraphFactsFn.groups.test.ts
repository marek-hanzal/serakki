import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphFlowEvidenceFn } from "~/graph/fn/readGraphFlowEvidenceFn";
import { readGraphOperationSummaryFn } from "~/graph/fn/readGraphOperationSummaryFn";
import { constantConditions } from "~test/condition/support/constantConditions";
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
		quantity: {
			min: 1,
			max: 2,
		},
	};
	const config = configFn({
		A: itemFn("A", {
			ruleSets: [
				...constantConditions.ruleSets,
				{
					uid: "members",
					title: "Members",
					rules: [
						{
							type: "exists",
							query: {
								selector,
								distance: "spaces",
							},
						},
					],
				},
			],
			lines: [
				lineFn("L", {
					input: [
						input,
						input,
					],
					outcome: outputFn("D"),
				}),
			],
			merge: [
				{
					action: "consume",
					target: selector,
					effect: "replace",
					result: "D",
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
	expect(facts.edges.filter(({ kind }) => kind === "rule-reference").map(({ to }) => to)).toEqual(
		[
			"item:B",
			"item:C",
		],
	);
	expect(facts.edges.filter(({ kind }) => kind === "merge-target").map(({ to }) => to)).toEqual([
		"item:B",
		"item:C",
	]);
	expect(facts.edges.filter(({ kind }) => kind === "merge-target-replacement")).toHaveLength(2);
	expect(facts.edges.filter(({ kind }) => kind === "merge-replacement")).toHaveLength(1);
	expect(new Set(facts.edges.map(({ id }) => id)).size).toBe(facts.edges.length);
	const index = compileGraphOperationIndexFn(facts);
	expect(index.operations).toHaveLength(2);
	const merge = index.operations.find(({ operation }) => operation.kind === "merge")!;
	expect(merge.sources).toEqual([
		{
			node: "item:A",
			role: "owner",
		},
		{
			node: "item:B",
			role: "target",
		},
		{
			node: "item:C",
			role: "target",
		},
	]);
	expect(merge.outputs).toHaveLength(1);
	expect(merge.outputs[0]?.to).toBe("item:D");
	expect(readGraphOperationSummaryFn(merge.operation, "A")).toMatchObject({
		targetGroup: "Pigments",
		replacement: "item:D",
	});
	expect(readGraphOperationSummaryFn(merge.operation, "A")).not.toHaveProperty("target");
	const line = index.operations.find(({ operation }) => operation.kind === "line")!;
	expect(line.outputs).toHaveLength(1);
	expect(
		index.participants.filter(
			({ operationId, role }) => operationId === line.operation.id && role === "input",
		),
	).toHaveLength(4);
	const evidence = readGraphFlowEvidenceFn(
		merge.operation,
		merge.outputs[0]!,
		"target",
		[
			"item:A",
			"item:B",
			"item:C",
		],
		index.nodes,
	);
	expect(evidence.facts).toContain('Target: Group "Pigments"');
	config.items.B!.groups!.reverse();
	const reordered = compileGraphFactsFn(prepareGameConfigFn(config));
	expect(reordered.edges.map(({ id }) => id)).toEqual(facts.edges.map(({ id }) => id));
});
