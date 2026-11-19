import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { readGraphDiscoveryFn } from "~studio/graph/fn/readGraphDiscoveryFn";
import { configFn, itemFn, lineFn } from "./compileGraphFactsFn.test/fixtures";

it("keeps Apply/Receive Order Self in its actual target namespace and exact Production references outside acquisition outputs", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				101: itemFn(101, {
					title: "A",
					interactions: [
						{
							uid: 4991,
							on: "apply",
							selector: {
								type: "item",
								itemUid: 102,
							},
							receiver: InteractionBranchSchema.parse({
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "order",
														target: {
															type: "self",
														},
														productionUid: 528,
													},
													{
														type: "order",
														target: {
															type: "query",
															itemUid: 102,
															distance: "near",
														},
														productionUid: 516,
													},
												],
											},
										],
									},
								],
							}),
						},
					],
				}),
				102: itemFn(102, {
					title: "B",
					production: {
						lines: [
							528,
							516,
						].map((uid) => ({
							...lineFn(524, {
								title: "recipe",
								description: "recipe",
							}),
							uid,
							runtimeMs: 100,
						})),
					},
				}),
			}),
		),
	);
	const edges = facts.edges.filter(({ kind }) => kind === "order-outcome");
	expect(
		edges.map(({ from, to, source, annotations }) => ({
			from,
			to,
			uid:
				annotations.outcome?.type === "order"
					? annotations.outcome.productionUid
					: undefined,
			source: source.join("."),
		})),
	).toEqual([
		{
			from: "item:101",
			to: "item:102",
			uid: 528,
			source: "items.101.interactions.0.receiver.sets.0.roll.0.outcome.0.productionUid",
		},
		{
			from: "item:101",
			to: "item:102",
			uid: 516,
			source: "items.101.interactions.0.receiver.sets.0.roll.0.outcome.1.productionUid",
		},
	]);
	const index = compileGraphOperationIndexFn(facts);
	expect(index.operations.flatMap(({ outputs }) => outputs)).toEqual([]);
	expect(
		index.participants
			.filter(({ edgeId }) => edges.some(({ id }) => id === edgeId))
			.map(({ role }) => role),
	).toEqual([
		"reference",
		"reference",
	]);
	const projected = readGraphDiscoveryFn(
		{
			projectId: "project",
			revision: 1,
			status: "yes",
			truncated: false,
			reasons: [],
			expansions: 0,
			paths: [],
			nodes: facts.nodes,
			operations: [],
			edges,
		},
		"snapshot",
		{
			nodes: new Map(
				facts.nodes.map((node) => [
					node.id,
					node,
				]),
			),
			edges: new Map(
				edges.map((edge) => [
					edge.id,
					edge,
				]),
			),
			operations: new Map(),
		},
	);
	expect(
		projected.edges.map(({ metadata }) => [
			metadata.productionUid,
			metadata.orderTarget,
			metadata.distance,
		]),
	).toEqual([
		[
			528,
			"self",
			undefined,
		],
		[
			516,
			"query",
			"near",
		],
	]);
});
