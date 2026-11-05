import { expect, it } from "vitest";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { configFn, itemFn, lineFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves state-changing roles and Condition provenance without inventing Remove or Counter producers", () => {
	const target = {
		type: "query",
		query: {
			selector: {
				type: "item",
				itemUid: "fed",
			},
			distance: "close",
		},
	};
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				wolf: itemFn("wolf", {
					lines: [
						lineFn("act", {
							input: [
								{
									type: "counter",
									counterUid: "energy",
									cost: 0.25,
									target,
								},
							],
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										...constantOutcomeConditions,
										enable: "guard",
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "remove",
														...constantOutcomeConditions,
													},
													{
														type: "counter",
														counterUid: "energy",
														operation: "subtract",
														amount: 0.5,
														target,
														...constantOutcomeConditions,
													},
												],
											},
										],
									},
								],
							},
						}),
					],
				}),
				fed: itemFn("fed", {
					counters: [
						{
							uid: "energy",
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
	const line = index.operations.find(({ operation }) => operation.kind === "line");
	if (line === undefined) throw new Error("Missing Line operation.");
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
		to: counterNode,
		source: [
			"items",
			"wolf",
			"lines",
			0,
			"outcome",
			"sets",
			0,
			"roll",
			0,
			"outcome",
			1,
			"counterUid",
		],
		annotations: {
			outcome: {
				operation: "subtract",
				amount: 0.5,
			},
		},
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
			"sets",
			0,
			"roll",
			0,
			"outcome",
			0,
			"type",
		],
	});
	expect(line.outputs).toEqual([]);
	expect(
		facts.edges.find(
			({ kind, source }) => kind === "outcome-set-condition" && source.at(-1) === "enable",
		),
	).toMatchObject({
		to: readGraphLogicIdFn({
			kind: "condition",
			ownerItemUid: "wolf",
			uid: "guard",
		}),
		source: [
			"items",
			"wolf",
			"lines",
			0,
			"outcome",
			"sets",
			0,
			"enable",
		],
	});
});
