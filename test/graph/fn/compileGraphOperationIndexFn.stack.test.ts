import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphFlowEvidenceFn } from "~/graph/fn/readGraphFlowEvidenceFn";
import { readGraphOperationSummaryFn } from "~/graph/fn/readGraphOperationSummaryFn";
import { configFn, itemFn, lineFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves state-changing roles and Condition provenance without inventing Restore, Remove or Counter producers", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				wolf: itemFn("wolf", {
					lines: [
						lineFn("transform", {
							input: [
								{
									type: "counter",
									counterUid: "energy",
									cost: 0.25,
									target: {
										type: "query",
										query: {
											selector: {
												type: "item",
												itemUid: "fed",
											},
											distance: "close",
										},
									},
								},
							],
							outcome: [
								{
									...constantOutcomeConditions,
									enable: "stack-guard",
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "stack",
													itemUid: "fed",
													...constantOutcomeConditions,
												},
												{
													type: "restore",
													...constantOutcomeConditions,
												},
												{
													type: "remove",
													...constantOutcomeConditions,
												},
												{
													type: "counter",
													counterUid: "energy",
													operation: "subtract",
													amount: 0.5,
													target: {
														type: "query",
														query: {
															selector: {
																type: "item",
																itemUid: "fed",
															},
															distance: "any",
														},
													},
													...constantOutcomeConditions,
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
				fed: itemFn("fed", {
					counters: [
						{
							uid: "energy",
							name: "energy",
							title: "Energy",
							initial: 2,
							max: 10,
						},
					],
				}),
			}),
		),
	);
	const index = compileGraphOperationIndexFn(facts);
	const line = index.operations.find(({ operation }) => operation.kind === "line")!;
	const counterNode = readGraphLogicIdFn({
		kind: "counter",
		ownerItemUid: "fed",
		uid: "energy",
	});
	const cost = facts.edges.find(({ kind }) => kind === "counter-input");
	expect(cost).toMatchObject({
		from: counterNode,
		to: "item:wolf",
		annotations: {
			input: {
				type: "counter",
				cost: 0.25,
			},
			inputIndex: 0,
		},
	});
	expect(index.participants).toContainEqual({
		operationId: line.operation.id,
		nodeId: counterNode,
		role: "input",
		edgeId: cost?.id,
	});
	expect(line.sources).toEqual([
		{
			node: "item:wolf",
			role: "owner",
		},
	]);
	expect(facts.edges.some(({ kind }) => kind === "line-material")).toBe(false);
	expect(facts.edges.find(({ kind }) => kind === "counter-outcome")).toMatchObject({
		from: "item:wolf",
		to: readGraphLogicIdFn({
			kind: "counter",
			ownerItemUid: "fed",
			uid: "energy",
		}),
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
			3,
			"counterUid",
		],
		annotations: {
			outcome: {
				operation: "subtract",
				amount: 0.5,
			},
		},
	});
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
	expect(facts.edges.find(({ kind }) => kind === "remove-outcome")).toMatchObject({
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
			2,
			"type",
		],
	});
	expect(
		facts.edges.find(
			({ kind, to }) =>
				kind === "outcome-set-condition" &&
				to ===
					readGraphLogicIdFn({
						kind: "condition",
						ownerItemUid: "wolf",
						uid: "stack-guard",
					}),
		),
	).toMatchObject({
		to: readGraphLogicIdFn({
			kind: "condition",
			ownerItemUid: "wolf",
			uid: "stack-guard",
		}),
		source: [
			"items",
			"wolf",
			"lines",
			0,
			"outcome",
			0,
			"enable",
		],
	});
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
		"Output set 1 enable Condition: stack-guard [" +
			JSON.stringify(
				readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "wolf",
					uid: "stack-guard",
				}),
			) +
			"]" +
			" (missing)",
	);
	expect(
		facts.edges.some(
			({ kind }) => kind === "merge-replacement" || kind === "merge-target-replacement",
		),
	).toBe(false);
});
