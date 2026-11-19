import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { configFn, itemFn } from "./compileGraphFactsFn.test/fixtures";

it("preserves repeated Item Rule definition references without creating Item dependencies or operations", () => {
	const ruleSet = {
		type: "group" as const,
		operator: "and" as const,
		uid: 3106,
		title: "Room",
		children: [
			{
				type: "in-space",
				spaceUid: 203,
				not: false,
			},
			{
				type: "in-space",
				spaceUid: 203,
				not: true,
			},
		],
	};
	const config = configFn({
		101: itemFn(101, {
			title: "A",
			conditions: [
				{
					uid: 2003,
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
				ownerItemUid: 101,
			},
			[
				"items",
				101,
			],
		],
	] as const) {
		for (const [ruleIndex, rule] of ruleSet.children.entries())
			expect(references).toContainEqual(
				expect.objectContaining({
					from: readGraphLogicIdFn({
						kind: "ruleset",
						uid: 3106,
						...owner,
					}),
					to: "space:203",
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
