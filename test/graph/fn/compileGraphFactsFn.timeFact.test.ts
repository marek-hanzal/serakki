import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { configFn, itemFn } from "./compileGraphFactsFn.test/fixtures";

// Repeated calendar references must preserve exact Rule and owner identity without inventing executable operations.
it("retains each Item/Space Rule-to-Atmosphere occurrence with fact, NOT and exact source", () => {
	const ruleSet = {
		uid: "calendar",
		title: "Calendar",
		rules: [
			{
				type: "time-fact",
				atmosphereUid: "atmosphere:default",
				fact: "dawn",
				not: true,
			},
			{
				type: "time-fact",
				atmosphereUid: "atmosphere:default",
				fact: "day",
				not: false,
			},
		],
	};
	const config = configFn({
		A: itemFn("A", {
			conditions: [
				{
					uid: "condition:check",
					title: "Check",
					ruleSets: [
						ruleSet,
					],
				},
			],
		}),
	});
	const space = config.spaces?.[0];
	if (space === undefined) throw new Error("Missing Space");
	const parsed = configFn(
		{
			A: itemFn("A", {
				conditions: [
					{
						uid: "condition:check",
						title: "Check",
						ruleSets: [
							ruleSet,
						],
					},
				],
			}),
		},
		{
			spaces: [
				{
					...space,
					conditions: [
						{
							uid: "condition:check",
							title: "Check",
							ruleSets: [
								ruleSet,
							],
						},
					],
				},
			],
		},
	);
	const facts = compileGraphFactsFn(prepareGameConfigFn(parsed));
	const references = facts.edges.filter(({ kind }) => kind === "rule-atmosphere");
	expect(references).toHaveLength(4);
	for (const [owner, prefix] of [
		[
			{
				ownerItemUid: "A",
			},
			[
				"items",
				"A",
			],
		],
		[
			{
				ownerSpaceUid: space.uid,
			},
			[
				"spaces",
				0,
			],
		],
	] as const) {
		for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
			expect(references).toContainEqual(
				expect.objectContaining({
					from: readGraphLogicIdFn({
						kind: "ruleset",
						uid: "calendar",
						...owner,
					}),
					to: "atmosphere:atmosphere:default",
					kind: "rule-atmosphere",
					source: [
						...prefix,
						"conditions",
						0,
						"ruleSets",
						0,
						"rules",
						ruleIndex,
						"atmosphereUid",
					],
					annotations: {
						ruleIndex,
						timeFact: rule.fact,
						not: rule.not,
					},
				}),
			);
		}
	}
	expect(new Set(references.map(({ id }) => id)).size).toBe(4);
	expect(compileGraphOperationIndexFn(facts).operations).toHaveLength(0);
});
