import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphDiscoveryFn } from "~/graph/fn/readGraphDiscoveryFn";
import { configFn, itemFn, lineFn } from "./compileGraphFactsFn.test/fixtures";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";

it("keeps Apply/Receive Order Self in its actual target namespace and exact Production references outside acquisition outputs", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				A: itemFn("A", {
					interactions: [
						{
							uid: "interaction",
							on: "apply",
							selector: {
								type: "item",
								itemUid: "B",
							},
							receiver: [
								{
									lineUid: "L",
									weight: 1,
								},
							],
						},
					],
					lines: [
						lineFn("L", {
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										...constantOutcomeConditions,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "order",
														target: {
															type: "self",
														},
														productionUid: "slow",
														...constantOutcomeConditions,
													},
													{
														type: "order",
														target: {
															type: "query",
															query: {
																selector: {
																	type: "item",
																	itemUid: "B",
																},
																distance: "near",
															},
														},
														productionUid: "fast",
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
				B: itemFn("B", {
					lines: [
						lineFn("recipe"),
					],
					production: {
						maxQueueSize: 2,
						lines: [
							"slow",
							"fast",
						].map((uid) => ({
							uid,
							lineUid: "recipe",
							runtimeMs: 100,
							show: "condition:always",
							hide: "condition:never",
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
			from: "item:A",
			to: "item:B",
			uid: "slow",
			source: "items.A.lines.0.outcome.sets.0.roll.0.outcome.0.productionUid",
		},
		{
			from: "item:A",
			to: "item:B",
			uid: "fast",
			source: "items.A.lines.0.outcome.sets.0.roll.0.outcome.1.productionUid",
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
			"slow",
			"self",
			undefined,
		],
		[
			"fast",
			"query",
			"near",
		],
	]);
});
