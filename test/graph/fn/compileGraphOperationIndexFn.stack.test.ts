import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { configFn, itemFn, lineFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves state-changing roles and Condition provenance without inventing Restore, Remove or Counter producers", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				wolf: itemFn("wolf", {
					lines: [
						...[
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
						{
							uid: "merge-line:b3629d6e87b752179ebbd736:target",
							title: "target Merge",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: [
								{
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "stack",
													itemUid: "fed",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
						{
							uid: "merge-line:b3629d6e87b752179ebbd736:dragged",
							title: "dragged Merge",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: [
								{
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
													destination: "previous",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					],
					merge: [
						{
							uid: "merge:b3629d6e87b752179ebbd736",
							on: "received" as const,
							first: "dragged",
							dragged: [
								{
									lineUid: "merge-line:b3629d6e87b752179ebbd736:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "merge-line:b3629d6e87b752179ebbd736:target",
									weight: 1,
								},
							],
						},
					],
				}),
				food: itemFn("food", {
					lines: [
						{
							uid: "merge-line:af00f065d75489def362fb26:target",
							title: "target Merge",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: [
								{
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "stack",
													itemUid: "fed",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
						{
							uid: "merge-line:af00f065d75489def362fb26:dragged",
							title: "dragged Merge",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: [
								{
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											type: "guaranteed",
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
						{
							uid: "merge-line:cf8d3b8ccda695cb5509f3fc:target",
							title: "target Merge",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: [
								{
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "restore",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
						{
							uid: "merge-line:cf8d3b8ccda695cb5509f3fc:dragged",
							title: "dragged Merge",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: [
								{
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											type: "guaranteed",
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
					],
					merge: [
						{
							uid: "merge:af00f065d75489def362fb26",
							on: "dragged" as const,
							first: "dragged",
							target: {
								type: "item",
								itemUid: "wolf",
							},
							dragged: [
								{
									lineUid: "merge-line:af00f065d75489def362fb26:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "merge-line:af00f065d75489def362fb26:target",
									weight: 1,
								},
							],
						},
						{
							uid: "merge:cf8d3b8ccda695cb5509f3fc",
							on: "dragged" as const,
							first: "dragged",
							target: {
								type: "item",
								itemUid: "wolf",
							},
							dragged: [
								{
									lineUid: "merge-line:cf8d3b8ccda695cb5509f3fc:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "merge-line:cf8d3b8ccda695cb5509f3fc:target",
									weight: 1,
								},
							],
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
	expect(
		facts.edges.find(({ kind, from }) => kind === "restore-outcome" && from === "item:wolf"),
	).toMatchObject({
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
	expect(
		facts.edges.find(({ kind, from }) => kind === "remove-outcome" && from === "item:wolf"),
	).toMatchObject({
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
	const transformations = index.operations.filter(
		({ operation }) => operation.kind === "line" && operation.execution?.type === "merge",
	);
	expect(
		index.operations
			.filter(({ operation }) => operation.kind === "merge")
			.every(({ outputs }) => outputs.length === 0),
	).toBe(true);
	expect(
		transformations.flatMap(({ operation, outputs }) =>
			outputs.map(({ kind, to }) => [
				operation.owner,
				kind,
				to,
			]),
		),
	).toEqual([
		[
			"item:food",
			"stack-outcome",
			"item:fed",
		],
		[
			"item:wolf",
			"stack-outcome",
			"item:fed",
		],
	]);
	expect(
		facts.edges
			.filter(({ kind }) => kind === "restore-outcome")
			.map(({ from, to }) => [
				from,
				to,
			]),
	).toEqual([
		[
			"item:food",
			"item:wolf",
		],
		[
			"item:wolf",
			"item:wolf",
		],
	]);
	expect(
		facts.edges
			.filter(({ kind }) => kind === "stack-outcome")
			.every(({ source }) => source[2] === "lines"),
	).toBe(true);
});
