import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { readGraphDiscoveryFn as projectDiscoveryFn } from "~studio/graph/fn/readGraphDiscoveryFn";
import { readGraphOperationSummaryFn } from "~studio/graph/fn/readGraphOperationSummaryFn";
import type { GraphOperationParticipant } from "~studio/graph/type/GraphOperationParticipant";
import type { GraphFacts } from "~studio/graph/type/GraphFacts";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import {
	adversarialConfigFn,
	configFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "./compileGraphFactsFn.test/fixtures";

const readGraphDiscoveryFn = (
	result: GraphResult,
	snapshotId: string,
	facts: GraphFacts,
	participants: readonly GraphOperationParticipant[] = [],
) => {
	const nodes = new Map(
		facts.nodes.map((node) => [
			node.id,
			node,
		]),
	);
	return projectDiscoveryFn(
		result,
		snapshotId,
		{
			nodes,
			edges: new Map(
				facts.edges.map((edge) => [
					edge.id,
					edge,
				]),
			),
			operations: new Map(
				facts.operations.map((operation) => [
					operation.id,
					readGraphOperationSummaryFn(
						operation,
						nodes.get(operation.owner)?.title ?? operation.owner,
					),
				]),
			),
		},
		participants,
	);
};

const resultFn = (facts: GraphFacts): GraphResult => ({
	projectId: "project",
	revision: 7,
	status: "yes",
	truncated: false,
	reasons: [],
	expansions: 2,
	nodes: facts.nodes.filter((node) => node.id === "item:101"),
	edges: facts.edges.filter(
		(edge) => edge.kind === "interaction-selector" || edge.kind === "line-material",
	),
	operations: facts.operations.filter((operation) => operation.owner === "item:101"),
	paths: [],
});

const factsFn = (count: number) =>
	compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				101: itemFn(101, {
					title: "Puppy",
					production: {
						lines: [
							lineFn(518, {
								title: "line",
								description: "large authored prose ".repeat(count),
								input: [
									{
										type: "materials",
										query: queryFn(102),
										quantity: 2,
									},
								],
								outcome: {
									type: "roll-set",
									sets: [
										{
											...outputFn(104).sets[0],
											available: 2018,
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
					interactions: [
						{
							uid: 4004,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: 102,
							},
							dragged: {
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
														type: "remove",
													},
												],
											},
										],
									},
								],
							},
							receiver: InteractionBranchSchema.parse({
								type: "roll-set",
								sets: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											roll: [
												{
													chance: 1,
													outcome: Array.from(
														{
															length: count,
														},
														() =>
															outputFn(104).sets[0].roll[0]
																.outcome[0],
													),
												},
											],
										},
									],
								}.sets.map((set) => ({
									...set,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "replace",
													itemUid: 103,
												},
											],
										},
										...set.roll,
									],
								})),
							}),
						},
					],
				}),
				102: itemFn(102, {
					title: "Fawn",
				}),
				103: itemFn(103, {
					title: "Puppy with Fawn",
				}),
				104: itemFn(104, {
					title: "D",
				}),
			}),
		),
	);

describe("compact graph discovery", () => {
	it("keeps discovery compact while updating the exact authored Outcome count", () => {
		const small = factsFn(1);
		const large = factsFn(2);
		const compact = readGraphDiscoveryFn(resultFn(small), "snapshot", small);
		expect(readGraphDiscoveryFn(resultFn(large), "snapshot", large)).toEqual({
			...compact,
			operations: compact.operations.map((operation) =>
				operation.kind === "interaction"
					? {
							...operation,
							targetOutcomeCount: 3,
						}
					: operation,
			),
		});
	});

	it("keeps receiver Apply/Receive headers separate from direct branch summaries without selected edges", () => {
		const facts = compileGraphFactsFn(
			prepareGameConfigFn(
				configFn({
					101: itemFn(101, {
						title: "Portal",
						interactions: [
							{
								uid: 4005,
								on: "receive" as const,
								selector: {
									type: "any",
								},
								dragged: {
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
															type: "item",
															subject: "self",
															placement: "drop",
															destination: {
																type: "space",
																spaceUid: 211,
															},
														},
													],
												},
											],
										},
									],
								},
								receiver: {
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
															type: "replace",
															itemUid: 114,
														},
													],
												},
											],
										},
									],
								},
							},
						],
					}),
				}),
			),
		);
		const result = readGraphDiscoveryFn(
			{
				...resultFn(facts),
				edges: [],
			},
			"snapshot",
			facts,
		);
		expect(result.operations.find(({ kind }) => kind === "interaction")).toMatchObject({
			owner: "item:101",
			ownership: "receiver",
			on: "receive",
			selectorType: "any",
			draggedOutcomeCount: 1,
			targetOutcomeCount: 1,
		});
		expect(result.nodes.map(({ id }) => id)).toContain("item:101");
		expect(result.operations.find(({ kind }) => kind === "interaction")).not.toHaveProperty(
			"replacement",
		);
		expect(result.operations.filter(({ kind }) => kind === "interaction-branch")).toHaveLength(
			2,
		);
	});
});

it("retains relationship meaning while leaving outcome bookkeeping to hydration", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(adversarialConfigFn()));
	const selected = facts.edges.find(
		(edge) =>
			edge.kind === "line-item-outcome" &&
			edge.annotations.outcome?.type === "item" &&
			edge.annotations.outcome.subject === "item" &&
			edge.annotations.outcome.quantity.min === 2,
	)!;
	const compact = readGraphDiscoveryFn(
		{
			...resultFn(facts),
			edges: [
				selected,
			],
		},
		"snapshot",
		facts,
	);
	expect(compact.edges[0].metadata).toEqual({
		outcomeForm: "roll-set",
		quantityMin: 2,
		quantityMax: 4,
		alternative: true,
		chance: 0,
		boardLocal: true,
	});
	const material = facts.edges.find(
		(edge) =>
			edge.kind === "line-material" &&
			edge.annotations.input?.type === "materials" &&
			edge.annotations.inputIndex === 1,
	)!;
	const input = readGraphDiscoveryFn(
		{
			...resultFn(facts),
			edges: [
				material,
			],
		},
		"snapshot",
		facts,
	);
	expect(input.edges[0].metadata).toEqual({
		inputType: "materials",
		distance: "close",
		quantity: 1,
		inputIndex: 1,
		boardLocal: true,
	});
});

it("keeps matching participant occurrences and their quantities separate without hydrating authored data", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(adversarialConfigFn()));
	const operations = facts.operations.filter((operation) => operation.kind === "line");
	const participants = compileGraphOperationIndexFn(facts).participants.filter(
		(participant) =>
			participant.role === "output" &&
			operations.some((operation) => operation.id === participant.operationId),
	);
	const result = readGraphDiscoveryFn(
		{
			...resultFn(facts),
			operations,
			edges: [],
			nodes: [],
		},
		"snapshot",
		facts,
		participants,
	);
	expect(result.matches).toHaveLength(participants.length);
	expect(result.matches).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				nodeId: "item:102",
				role: "output",
				edgeKind: "line-item-outcome",
				metadata: expect.objectContaining({
					quantityMin: 2,
					quantityMax: 4,
					chance: 0,
					alternative: true,
				}),
			}),
		]),
	);
	expect(result.nodes.some((node) => node.id === "item:102")).toBe(true);
	expect(result.matches?.every((evidence) => evidence.role === "output")).toBe(true);
	expect(result.edges).toEqual([]);
	const ranked = [
		...facts.operations,
	].reverse();
	expect(
		readGraphDiscoveryFn(
			{
				...resultFn(facts),
				operations: ranked,
				edges: [],
			},
			"snapshot",
			facts,
		).operations.map((operation) => operation.id),
	).toEqual(ranked.map((operation) => operation.id));
});

it("retains material quantity and selection distance on exact input occurrences", () => {
	const facts = factsFn(1);
	const participants = compileGraphOperationIndexFn(facts).participants.filter(
		(participant) => participant.role === "input",
	);
	const result = readGraphDiscoveryFn(
		{
			...resultFn(facts),
			edges: [],
		},
		"snapshot",
		facts,
		participants,
	);
	expect(result.matches?.find((entry) => entry.edgeKind === "line-material")).toMatchObject({
		nodeId: "item:102",
		metadata: {
			quantity: 2,
			distance: "far",
		},
	});
});

it("does not leak enclosing outcome quantities into guard references", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(adversarialConfigFn()));
	const result = readGraphDiscoveryFn(
		{
			...resultFn(facts),
			edges: facts.edges,
		},
		"snapshot",
		facts,
	);
	const outcomeGuard = facts.edges.find(
		(edge) =>
			edge.kind === "outcome-condition" &&
			edge.annotations.outcomeIndex === 0 &&
			edge.annotations.outcomeConditionField === "available",
	)!;
	expect(outcomeGuard).toBeDefined();
	const guard = result.edges.find((edge) => edge.id === outcomeGuard.id)!;
	expect(guard.metadata.outcomeConditionField).toBe("available");
	expect(guard.metadata).not.toHaveProperty("distance");
	expect(guard.metadata).not.toHaveProperty("boardLocal");
	expect(guard.metadata).not.toHaveProperty("quantityMin");
	expect(guard.metadata).not.toHaveProperty("quantityMax");
});
