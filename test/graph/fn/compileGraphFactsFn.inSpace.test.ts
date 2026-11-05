import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { configFn, itemFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves repeated Item Rule definition references without creating Item dependencies or operations", () => {
	const ruleSet = {
		type: "group" as const,
		operator: "and" as const,
		uid: "room",
		title: "Room",
		children: [
			{
				type: "in-space",
				spaceUid: "home",
				not: false,
			},
			{
				type: "in-space",
				spaceUid: "home",
				not: true,
			},
		],
	};
	const config = configFn({
		A: itemFn("A", {
			conditions: [
				{
					uid: "condition:check",
					title: "Check",
					root: ruleSet,
				},
			],
		}),
	});
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const references = facts.edges.filter(({ kind }) => kind === "rule-space");
	expect(references).toHaveLength(2);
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
	] as const) {
		for (const [ruleIndex, rule] of ruleSet.children.entries())
			expect(references).toContainEqual(
				expect.objectContaining({
					from: readGraphLogicIdFn({
						kind: "ruleset",
						uid: "room",
						...owner,
					}),
					to: "space:home",
					source: [
						...prefix,
						"conditions",
						0,
						"root",
						"children",
						ruleIndex,
						"spaceUid",
					],
					annotations: {
						ruleIndex,
						not: rule.not,
					},
					operationId: undefined,
				}),
			);
	}
	expect(new Set(references.map(({ id }) => id)).size).toBe(references.length);
	expect(facts.edges.filter(({ kind }) => kind === "rule-reference")).toEqual([]);
	expect(compileGraphOperationIndexFn(facts).operations).toHaveLength(0);
});
