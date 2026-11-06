import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { readGraphFlowEvidenceFn } from "~/graph/fn/readGraphFlowEvidenceFn";
import { configFn, itemFn, lineFn, outputFn, queryFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves selected branch provenance, disabled and zero-chance facts, and exact scoped Condition gates without evaluating them", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn(
				{
					owner: itemFn("owner", {
						production: {
							lines: [
								{
									...lineFn("digest", {
										input: [
											{
												type: "materials",
												query: queryFn("input", "close"),
												quantity: 2,
												mode: "reserve",
											},
										],
										outcome: {
											type: "roll-set",
											sets: [
												{
													type: "roll",
													weight: 7,
													available: "set-guard",
													roll: [
														{
															chance: 0,
															outcome: [
																{
																	subject: "item" as const,
																	type: "item",
																	itemUid: "result",
																	destination: {
																		type: "space",
																		spaceUid: "room-7",
																	},
																	quantity: {
																		min: 1,
																		max: 2,
																	},
																	available: "leaf-veto",
																},
															],
														},
													],
												},
												{
													...outputFn("other").sets[0],
													available: "unrelated-guard",
												},
											],
										},
									}),
									uid: "use:digest",
									available: "condition:nighttime",
									runtimeMs: {
										base: 0,
									},
								},
							],
						},
						conditions: [
							...timeConditions.conditions,
							...[
								{
									uid: "set-guard",
									title: "Set guard",
								},
								{
									uid: "leaf-veto",
									title: "Leaf veto",
								},
								{
									uid: "unrelated-guard",
									title: "Unrelated guard",
								},
							].map((condition) => ({
								...condition,
								root: {
									type: "group" as const,
									operator: "and" as const,
									uid: `ruleset:${condition.uid}`,
									title: "Nighttime",
									not: false,
									children: [
										{
											type: "time",
											min: 600,
											max: 900,
											not: true,
										},
									],
								},
							})),
						],
					}),
					input: itemFn("input"),
					plague: itemFn("plague", {
						title: "Plague",
					}),
					result: itemFn("result"),
					other: itemFn("other"),
					unrelated: itemFn("unrelated"),
				},
				{},
			),
		),
	);
	const operation = facts.operations[0]!;
	const output = facts.edges.find(
		(edge) => edge.kind === "line-item-outcome" && edge.to === "item:result",
	)!;
	const evidence = readGraphFlowEvidenceFn(
		operation,
		output,
		"input",
		[
			"item:owner",
			"item:input",
		],
		new Map(
			facts.nodes.map((node) => [
				node.id,
				node,
			]),
		),
	);
	const text = evidence.facts.join("\n");
	expect(evidence.participants).toEqual([
		"item:owner",
		"item:input",
	]);
	expect(text).toContain(
		"Available Condition: Nighttime [" +
			JSON.stringify(
				readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "owner",
					uid: "condition:nighttime",
				}),
			) +
			"]" +
			"",
	);
	expect(text).toContain("input [item:input]; distance=close; ×2; mode=reserve");
	expect(text).toContain(
		"Output set 1 available Condition: Set guard [" +
			JSON.stringify(
				readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "owner",
					uid: "set-guard",
				}),
			) +
			"]" +
			"",
	);
	expect(text).toContain("Output set 1/2; relative weight=7");

	expect(text).toContain("Roll 1/1: chance=0; outcome 1/1");
	expect(text).toContain(
		'Output: result [item:result] ×1–2; placement=drop; destination={"type":"space","spaceUid":"room-7"}',
	);
	expect(text).toContain(
		"Selected outcome available Condition: Leaf veto [" +
			JSON.stringify(
				readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "owner",
					uid: "leaf-veto",
				}),
			) +
			"]" +
			"",
	);
	expect(text).not.toContain("unrelated");
});
