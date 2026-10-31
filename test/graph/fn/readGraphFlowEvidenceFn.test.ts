import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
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
						lines: [
							lineFn("digest", {
								enable: "condition:never",
								input: [
									{
										type: "materials",
										query: queryFn("input", "close"),
										quantity: {
											min: 2,
											max: 4,
										},
										mode: "reserve",
										units: {
											cost: 3,
											from: "self",
										},
									},
								],
								outcome: [
									{
										weight: 7,
										...constantOutcomeConditions,
										enable: "set-guard",
										roll: [
											{
												type: "chance",
												chance: 0,
												outcome: [
													{
														type: "item",
														itemUid: "result",
														spaceUid: "room-7",
														quantity: {
															min: 1,
															max: 2,
														},
														...constantOutcomeConditions,
														disable: "leaf-veto",
													},
												],
											},
										],
									},
									{
										...outputFn("other")[0],
										disable: "unrelated-guard",
									},
								],
							}),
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
				{
					conditions: [
						...constantConditions.conditions,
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
							ruleSets: [
								{
									ruleSetUid: "ruleset:never",
								},
							],
						})),
					],
				},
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
	expect(text).toContain("enable Condition: Never [condition:condition:never]");
	expect(text).toContain(
		"input [item:input]; distance=close; ×2–4; mode=reserve; units cost=3; paid by=self",
	);
	expect(text).toContain("Output set 1 enable Condition: Set guard [condition:set-guard]");
	expect(text).toContain("Output set 1/2; relative weight=7");
	expect(text).toContain("Output set 1 disable Condition: Never [condition:condition:never]");
	expect(text).toContain("Roll 1/1: chance; chance=0; outcome 1/1");
	expect(text).toContain("Output: result [item:result] ×1–2; placement=drop; space=room-7");
	expect(text).toContain("Selected outcome disable Condition: Leaf veto [condition:leaf-veto]");
	expect(text).not.toContain("unrelated");
});
