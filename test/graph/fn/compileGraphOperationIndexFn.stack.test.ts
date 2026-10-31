import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphFlowEvidenceFn } from "~/graph/fn/readGraphFlowEvidenceFn";
import { readGraphOperationSummaryFn } from "~/graph/fn/readGraphOperationSummaryFn";
import { configFn, itemFn, lineFn, queryFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves Stack roles and rule provenance without inventing a Restore producer", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				wolf: itemFn("wolf", {
					lines: [
						lineFn("transform", {
							outcome: [
								{
									rules: [
										{
											type: "enable",
											when: [
												{
													type: "in-stack",
												},
												{
													type: "exists",
													query: queryFn("food"),
												},
											],
										},
									],
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "stack",
													itemUid: "fed",
													rules: [],
												},
												{
													type: "restore",
													rules: [],
												},
											],
										},
									],
								},
							],
						}),
					],
					merge: [
						{
							action: "space",
							space: "previous",
							effect: "stack",
							result: "fed",
						},
					],
				}),
				food: itemFn("food", {
					merge: [
						{
							action: "consume",
							target: {
								type: "item",
								itemUid: "wolf",
							},
							effect: "stack",
							result: "fed",
						},
						{
							action: "consume",
							target: {
								type: "item",
								itemUid: "wolf",
							},
							effect: "restore",
						},
					],
				}),
				fed: itemFn("fed"),
			}),
		),
	);
	const index = compileGraphOperationIndexFn(facts);
	const line = index.operations.find(({ operation }) => operation.kind === "line")!;
	expect(
		line.outputs.map(({ kind, from, to }) => [
			kind,
			from,
			to,
		]),
	).toEqual([
		[
			"stack-outcome",
			"item:wolf",
			"item:fed",
		],
	]);
	expect(facts.edges.find(({ kind }) => kind === "restore-outcome")).toMatchObject({
		from: "item:wolf",
		to: "item:wolf",
		source: [
			"items",
			"wolf",
			"lines",
			0,
			"outcome",
			0,
			"roll",
			0,
			"outcome",
			1,
			"type",
		],
	});
	expect(facts.edges.filter(({ kind }) => kind === "rule-reference")).toMatchObject([
		{
			to: "item:food",
			source: [
				"items",
				"wolf",
				"lines",
				0,
				"outcome",
				0,
				"rules",
				0,
				"when",
				1,
				"query",
				"selector",
				"itemUid",
			],
		},
	]);
	const transformations = index.operations.filter(({ operation }) => operation.kind === "merge");
	expect(
		transformations.map(({ operation, outputs }) => [
			operation.owner,
			outputs.map(({ kind, to }) => [
				kind,
				to,
			]),
		]),
	).toEqual([
		[
			"item:food",
			[
				[
					"merge-stack",
					"item:fed",
				],
			],
		],
		[
			"item:food",
			[],
		],
		[
			"item:wolf",
			[
				[
					"merge-stack",
					"item:fed",
				],
			],
		],
	]);
	expect(facts.edges.find(({ kind }) => kind === "merge-target-stack")).toMatchObject({
		from: "item:wolf",
		to: "item:fed",
		source: [
			"items",
			"food",
			"merge",
			0,
			"result",
		],
		annotations: {
			role: "target",
		},
	});
	expect(facts.edges.filter(({ kind }) => kind === "merge-restore")).toMatchObject([
		{
			from: "item:food",
			to: "item:wolf",
			annotations: {
				role: "target",
			},
		},
	]);
	expect(
		readGraphOperationSummaryFn(
			transformations.find(({ operation }) => operation.owner === "item:wolf")!.operation,
			"Wolf",
		),
	).toMatchObject({
		effect: "stack",
		stackForm: "item:fed",
		ownership: "receiver",
	});
	const evidence = readGraphFlowEvidenceFn(
		line.operation,
		line.outputs[0],
		"owner",
		[],
		index.nodes,
	);
	expect(evidence.facts).toContain(
		"Output set 1 rule 1: enable when ALL (exact subject belongs to a sleeping form) AND (food [item:food]; distance=far; quantity > 0)",
	);
	expect(
		facts.edges.some(
			({ kind }) => kind === "merge-replacement" || kind === "merge-target-replacement",
		),
	).toBe(false);
});
