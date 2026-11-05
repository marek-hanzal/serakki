import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphDiscoveryFn as projectDiscoveryFn } from "~/graph/fn/readGraphDiscoveryFn";
import { readGraphOperationSummaryFn } from "~/graph/fn/readGraphOperationSummaryFn";
import type { GraphOperationParticipant } from "~/graph/type/GraphOperationParticipant";
import type { GraphFacts } from "~/graph/type/GraphFacts";
import type { GraphResult } from "~/graph/type/GraphResult";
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
	nodes: facts.nodes.filter((node) => node.id === "item:A"),
	edges: facts.edges.filter(
		(edge) => edge.kind === "interaction-selector" || edge.kind === "line-material",
	),
	operations: facts.operations.filter((operation) => operation.owner === "item:A"),
	paths: [],
});

const factsFn = (count: number) =>
	compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				A: itemFn("A", {
					title: "Puppy",
					lines: [
						...[
							lineFn("line", {
								description: "large authored prose ".repeat(count),
								input: [
									{
										type: "materials",
										query: queryFn("B"),
										mode: "reserve",
										quantity: 2,
									},
								],
								outcome: {
									type: "roll-set",
									sets: [
										{
											...outputFn("D").sets[0],
											enable: "unselected-guard",
										},
									],
								},
							}),
						],
						{
							uid: "interaction-line:412b3e33699ab0e2d1dcaba2:target",
							title: "target Apply/Receive",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: OutcomeTableSchema.parse({
								type: "roll-set",
								sets: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											...constantOutcomeConditions,
											roll: [
												{
													chance: 1,
													outcome: Array.from(
														{
															length: count,
														},
														() =>
															outputFn("D").sets[0].roll[0]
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
													itemUid: "C",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
										...set.roll,
									],
								})),
							}),
						},
						{
							uid: "interaction-line:412b3e33699ab0e2d1dcaba2:dragged",
							title: "dragged Apply/Receive",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										enable: "condition:always",
										disable: "condition:never",
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "remove",
														enable: "condition:always",
														disable: "condition:never",
													},
												],
											},
										],
									},
								],
							},
						},
					],
					interactions: [
						{
							uid: "interaction:412b3e33699ab0e2d1dcaba2",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "B",
							},
							dragged: [
								{
									lineUid: "interaction-line:412b3e33699ab0e2d1dcaba2:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "interaction-line:412b3e33699ab0e2d1dcaba2:target",
									weight: 1,
								},
							],
						},
					],
				}),
				B: itemFn("B", {
					title: "Fawn",
				}),
				C: itemFn("C", {
					title: "Puppy with Fawn",
				}),
				D: itemFn("D"),
			}),
		),
	);

describe("compact graph discovery", () => {
	it("keeps selected discovery constant as prose and unselected outcomes grow", () => {
		const small = factsFn(1);
		const large = factsFn(300);
		const compact = readGraphDiscoveryFn(resultFn(small), "snapshot", small);
		expect(readGraphDiscoveryFn(resultFn(large), "snapshot", large)).toEqual(compact);
	});

	it("keeps receiver Apply/Receive headers separate from explicit Line summaries without selected edges", () => {
		const facts = compileGraphFactsFn(
			prepareGameConfigFn(
				configFn({
					A: itemFn("A", {
						lines: [
							{
								uid: "interaction-line:4b195fca8c3d96a94d01b49f:target",
								title: "target Apply/Receive",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											enable: "condition:always",
											disable: "condition:never",
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "replace",
															itemUid: "missing",
															enable: "condition:always",
															disable: "condition:never",
														},
													],
												},
											],
										},
									],
								},
							},
							{
								uid: "interaction-line:4b195fca8c3d96a94d01b49f:dragged",
								title: "dragged Apply/Receive",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											enable: "condition:always",
											disable: "condition:never",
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
																spaceUid: "room-9",
															},
															enable: "condition:always",
															disable: "condition:never",
														},
													],
												},
											],
										},
									],
								},
							},
						],
						title: "Portal",
						interactions: [
							{
								uid: "interaction:4b195fca8c3d96a94d01b49f",
								on: "receive" as const,
								selector: {
									type: "any",
								},
								dragged: [
									{
										lineUid:
											"interaction-line:4b195fca8c3d96a94d01b49f:dragged",
										weight: 1,
									},
								],
								receiver: [
									{
										lineUid: "interaction-line:4b195fca8c3d96a94d01b49f:target",
										weight: 1,
									},
								],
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
			owner: "item:A",
			ownership: "receiver",
			on: "receive",
			selectorType: "any",
			draggedLineCount: 1,
			targetLineCount: 1,
		});
		expect(result.nodes.map(({ id }) => id)).toContain("item:A");
		expect(result.operations.find(({ kind }) => kind === "interaction")).not.toHaveProperty(
			"replacement",
		);
		expect(result.operations.filter(({ kind }) => kind === "line")).toHaveLength(2);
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
			edge.annotations.input.mode === "reserve",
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
		mode: "reserve",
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
				nodeId: "item:B",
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
	expect(result.nodes.some((node) => node.id === "item:B")).toBe(true);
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
		nodeId: "item:B",
		metadata: {
			quantity: 2,
			mode: "reserve",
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
			edge.annotations.outcomeConditionField === "enable",
	)!;
	expect(outcomeGuard).toBeDefined();
	const guard = result.edges.find((edge) => edge.id === outcomeGuard.id)!;
	expect(guard.metadata.outcomeConditionField).toBe("enable");
	expect(guard.metadata).not.toHaveProperty("distance");
	expect(guard.metadata).not.toHaveProperty("boardLocal");
	expect(guard.metadata).not.toHaveProperty("quantityMin");
	expect(guard.metadata).not.toHaveProperty("quantityMax");
});
