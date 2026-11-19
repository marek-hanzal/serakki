import { expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import { configFn, itemFn, lineFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves state-changing roles and Condition provenance without inventing Remove or Counter producers", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn(
				{
					129: itemFn(129, {
						title: "wolf",
						counters: [
							{
								uid: 5002,
								initial: 2,
								max: 10,
							},
						],
						production: {
							lines: [
								lineFn(511, {
									title: "act",
									description: "act",
									outcome: {
										type: "roll-set",
										sets: [
											{
												type: "roll",
												available: 2009,
												roll: [
													{
														chance: 1,
														outcome: [
															{
																type: "remove",
															},
															{
																type: "counter",
																counterUid: 5002,
																delta: -0.5,
															},
														],
													},
												],
											},
										],
									},
								}),
							].map((line) => ({
								...line,
								uid: line.uid,
								runtimeMs: 0,
								ui: "default",
							})),
						},
					}),
				},
				{
					counters: [
						{
							uid: 5002,
							title: "Energy",
						},
					],
				},
			),
		),
	);
	const index = compileGraphOperationIndexFn(facts);
	const line = index.operations.find(({ operation }) => operation.kind === "line");
	if (line === undefined) throw new Error("Missing Line operation.");
	const counterNode = "counter:5002";
	expect(line.sources).toEqual([
		{
			node: "item:129",
			role: "owner",
		},
	]);
	expect(facts.edges.some(({ kind }) => kind === "line-material")).toBe(false);
	expect(facts.edges.find(({ kind }) => kind === "counter-outcome")).toMatchObject({
		from: "item:129",
		to: counterNode,
		source: [
			"items",
			129,
			"production",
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
				delta: -0.5,
			},
		},
	});
	expect(facts.edges.find(({ kind }) => kind === "remove-outcome")).toMatchObject({
		from: "item:129",
		to: "item:129",
		source: [
			"items",
			129,
			"production",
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
			({ kind, source }) => kind === "outcome-set-condition" && source.at(-1) === "available",
		),
	).toMatchObject({
		to: readGraphLogicIdFn({
			kind: "condition",
			ownerItemUid: 129,
			uid: 2009,
		}),
		source: [
			"items",
			129,
			"production",
			"lines",
			0,
			"outcome",
			"sets",
			0,
			"available",
		],
	});
});
