import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { readGraphFlowEvidenceFn } from "~studio/graph/fn/readGraphFlowEvidenceFn";
import { configFn, itemFn, lineFn, outputFn, queryFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves selected branch provenance, disabled and zero-chance facts, and exact scoped Condition gates without evaluating them", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn(
				{
					116: itemFn(116, {
						title: "owner",
						production: {
							lines: [
								{
									...lineFn(514, {
										title: "digest",
										description: "digest",
										input: [
											{
												type: "materials",
												query: queryFn(110, "close"),
												quantity: 2,
											},
										],
										outcome: {
											type: "roll-set",
											sets: [
												{
													type: "roll",
													weight: 7,
													available: 2016,
													roll: [
														{
															chance: 0,
															outcome: [
																{
																	subject: "item" as const,
																	type: "item",
																	itemUid: 123,
																	destination: {
																		type: "space",
																		spaceUid: 209,
																	},
																	quantity: {
																		min: 1,
																		max: 2,
																	},
																	available: 2012,
																},
															],
														},
													],
												},
												{
													...outputFn(115).sets[0],
													available: 2017,
												},
											],
										},
									}),
									uid: 530,
									runWhile: 100466,
									runtimeMs: 0,
								},
							],
						},
						conditions: [
							...timeConditions({
								daytime: 100464,
								daytimeRuleSet: 100465,
								nighttime: 100466,
								nighttimeRuleSet: 100467,
							}).conditions,
							...[
								{
									uid: 2016,
									title: "Set guard",
								},
								{
									uid: 2012,
									title: "Leaf veto",
								},
								{
									uid: 2017,
									title: "Unrelated guard",
								},
							].map((condition) => ({
								...condition,
								root: {
									type: "group" as const,
									operator: "and" as const,
									uid: condition.uid + 1000,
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
					110: itemFn(110, {
						title: "input",
					}),
					117: itemFn(117, {
						title: "Plague",
					}),
					123: itemFn(123, {
						title: "result",
					}),
					115: itemFn(115, {
						title: "other",
					}),
					128: itemFn(128, {
						title: "unrelated",
					}),
				},
				{},
			),
		),
	);
	const operation = facts.operations[0]!;
	const output = facts.edges.find(
		(edge) => edge.kind === "line-item-outcome" && edge.to === "item:123",
	)!;
	const evidence = readGraphFlowEvidenceFn(
		operation,
		output,
		"input",
		[
			"item:116",
			"item:110",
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
		"item:116",
		"item:110",
	]);
	expect(text).toContain(
		"Run while Condition (start and continuation): Nighttime [" +
			JSON.stringify(
				readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: 116,
					uid: 100466,
				}),
			) +
			"]" +
			"",
	);
	expect(text).toContain("input [item:110]; distance=close; ×2; consumed");
	expect(text).toContain(
		"Output set 1 available Condition: Set guard [" +
			JSON.stringify(
				readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: 116,
					uid: 2016,
				}),
			) +
			"]" +
			"",
	);
	expect(text).toContain("Output set 1/2; relative weight=7");

	expect(text).toContain("Roll 1/1: chance=0; outcome 1/1");
	expect(text).toContain(
		'Output: result [item:123] ×1–2; placement=drop; destination={"type":"space","spaceUid":209}',
	);
	expect(text).toContain(
		"Selected outcome available Condition: Leaf veto [" +
			JSON.stringify(
				readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: 116,
					uid: 2012,
				}),
			) +
			"]" +
			"",
	);
	expect(text).not.toContain("unrelated");
});
