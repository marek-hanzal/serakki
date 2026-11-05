import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import {
	adversarialConfigFn,
	configFn,
	expiryLineFn,
	itemFn,
	lineFn,
	outputFn,
} from "./compileGraphFactsFn.test/fixtures";

it("does not collapse repeated drops or lose Condition gates inside zero-chance Space and Reset outcomes", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(adversarialConfigFn()));
	const outputs = facts.edges.filter(
		(edge) =>
			edge.kind === "line-item-outcome" &&
			facts.operations.find(({ id }) => id === edge.operationId)?.kind === "line" &&
			!facts.operations.some(
				(operation) =>
					operation.id === edge.operationId &&
					operation.kind === "line" &&
					operation.execution?.type === "interaction",
			),
	);
	expect(
		outputs.map(({ from, to, annotations }) => [
			from,
			to,
			annotations.setIndex,
			annotations.rollIndex,
			annotations.outcomeIndex,
			annotations.setWeight,
			annotations.chance,
		]),
	).toEqual([
		[
			"item:A",
			"item:B",
			0,
			0,
			0,
			7,
			0,
		],
		[
			"item:A",
			"item:B",
			0,
			0,
			3,
			7,
			0,
		],
		[
			"item:A",
			"item:B",
			0,
			1,
			0,
			7,
			1,
		],
		[
			"item:A",
			"item:B",
			1,
			0,
			0,
			2,
			1,
		],
		[
			"item:A",
			"item:B",
			0,
			0,
			0,
			1,
			1,
		],
	]);
	expect(new Set(outputs.map((edge) => edge.id)).size).toBe(5);
	expect(new Set(outputs.map((edge) => edge.annotations.setId)).size).toBe(3);
	expect(new Set(outputs.map((edge) => edge.annotations.rollId)).size).toBe(4);
	expect(outputs[0]?.annotations.outcome).toMatchObject({
		placement: "random",
		quantity: {
			min: 2,
			max: 4,
		},
	});
	const tablePath = [
		"items",
		"A",
		"lines",
		0,
		"outcome",
		"sets",
		0,
	];
	for (const [kind, to, path] of [
		[
			"outcome-set-condition",
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "A",
				uid: "blocked",
			}),
			[
				...tablePath,
				"enable",
			],
		],
		[
			"outcome-condition",
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "A",
				uid: "hidden",
			}),
			[
				...tablePath,
				"roll",
				0,
				"outcome",
				1,
				"disable",
			],
		],
		[
			"outcome-condition",
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "A",
				uid: "blocked",
			}),
			[
				...tablePath,
				"roll",
				0,
				"outcome",
				2,
				"enable",
			],
		],
	])
		expect(facts.edges).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					source: path,
					to,
					kind,
				}),
			]),
		);
	expect(facts.edges).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:A",
				to: "space:T",
				kind: "space-outcome",
				annotations: expect.objectContaining({
					chance: 0,
					boardLocal: false,
				}),
			}),
			expect.objectContaining({
				from: "item:A",
				to: "space:T",
				kind: "space-reset-outcome",
				annotations: expect.objectContaining({
					chance: 0,
					boardLocal: true,
				}),
			}),
		]),
	);
});

it("retains current and startup definition references separately from repeated placements", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(adversarialConfigFn()));
	expect(
		facts.edges
			.filter((edge) => edge.kind === "start-space")
			.map((edge) => [
				edge.from,
				edge.to,
				edge.source,
			]),
	).toEqual([
		[
			"start",
			"space:T",
			[
				"start",
				"currentSpaceUid",
			],
		],
		[
			"start",
			"space:T",
			[
				"start",
				"initialSpaceUids",
				0,
			],
		],
	]);
	expect(
		facts.edges
			.filter((edge) => edge.kind === "space-item")
			.map((edge) => [
				edge.from,
				edge.to,
				edge.annotations.position,
			]),
	).toEqual([
		[
			"space:T",
			"item:A",
			{
				x: 0,
				y: 0,
			},
		],
		[
			"space:T",
			"item:B",
			{
				x: 1,
				y: 0,
			},
		],
		[
			"space:T",
			"item:B",
			{
				x: 2,
				y: 0,
			},
		],
	]);
	expect(facts.edges.some((edge) => edge.from === "item:A" && edge.to === "space:T")).toBe(true);
	expect(
		facts.edges.some((edge) => edge.from === "space:T" && edge.to.startsWith("space:")),
	).toBe(false);
});

it("does not invent a template destination from an earlier Space outcome", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				A: itemFn("A", {
					lines: [
						lineFn("L", {
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										...constantOutcomeConditions,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "space",
														space: {
															type: "space",
															spaceUid: "room-7",
														},
														...constantOutcomeConditions,
													},
													{
														type: "space-reset",
														spaceUid: "T",
														...constantOutcomeConditions,
													},
													{
														type: "space",
														space: {
															type: "space",
															spaceUid: "room-8",
														},
														...constantOutcomeConditions,
													},
													{
														type: "space-reset",
														spaceUid: "T",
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
			}),
		),
	);
	const outputs = facts.edges.filter(
		(edge) => edge.kind === "space-outcome" || edge.kind === "space-reset-outcome",
	);
	expect(
		outputs.map((edge) => [
			edge.from,
			edge.to,
			edge.annotations.outcomeIndex,
		]),
	).toEqual([
		[
			"item:A",
			"space:room-7",
			0,
		],
		[
			"item:A",
			"space:T",
			1,
		],
		[
			"item:A",
			"space:room-8",
			2,
		],
		[
			"item:A",
			"space:T",
			3,
		],
	]);
	expect(new Set(outputs.map((edge) => edge.id)).size).toBe(4);
	expect(
		facts.edges.some((edge) => edge.from === "space:room-7" || edge.from === "space:room-8"),
	).toBe(false);
});

it("retains an explicit Space target space without treating it as board-local", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				A: itemFn("A", {
					lines: [
						lineFn("L", {
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										...constantOutcomeConditions,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "space-reset",
														spaceUid: "T",
														targetSpaceUid: "room-12",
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
			}),
		),
	);
	expect(facts.edges).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:A",
				to: "space:T",
				kind: "space-reset-outcome",
				annotations: expect.objectContaining({
					boardLocal: false,
					outcome: expect.objectContaining({
						targetSpaceUid: "room-12",
					}),
				}),
			}),
		]),
	);
});

it("retains authored interval and termination line outcomes", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				A: itemFn("A", {
					interval: {
						intervalMs: 100,
						lines: [
							{
								lineUid: "L",
								weight: 3,
							},
						],
					},
					lines: [
						lineFn("L", {
							outcome: outputFn("B"),
						}),
					],
				}),
				B: itemFn("B", {
					lines: [
						expiryLineFn("B-expiry", outputFn("A")),
					],
					lifetime: {
						durationMs: 100,
						lines: [
							{
								lineUid: "B-expiry",
								weight: 1,
							},
						],
					},
					interval: {
						intervalMs: 100,
					},
				}),
			}),
		),
	);
	expect(facts.operations).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				kind: "line",
				owner: "item:A",
				execution: expect.objectContaining({
					weight: 3,
					type: "interval",
					trigger: "clock-interval",
					runtimeMs: 0,
				}),
			}),
			expect.objectContaining({
				kind: "interval",
				owner: "item:B",
				data: expect.objectContaining({
					intervalMs: 100,
				}),
			}),
		]),
	);
	expect(facts.edges).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				kind: "line-item-outcome",
				from: "item:A",
				to: "item:B",
			}),
			expect.objectContaining({
				kind: "line-item-outcome",
				from: "item:B",
				to: "item:A",
			}),
		]),
	);
});

it("preserves Previous Space as a dynamic destination with separate outcome and transport provenance", () => {
	const config = configFn({
		A: itemFn("A", {
			lines: [
				...[
					lineFn("return", {
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									...constantOutcomeConditions,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "space",
													space: "previous",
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
				{
					uid: "interaction-line:cff0c07d4c12c9a73c9f0c14:dragged",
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
												destination: "previous",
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
					uid: "interaction:cff0c07d4c12c9a73c9f0c14",
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: [
						{
							lineUid: "interaction-line:cff0c07d4c12c9a73c9f0c14:dragged",
							weight: 1,
						},
					],
				},
			],
		}),
	});
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	expect(facts.nodes.find(({ id }) => id === "destination:previous")).toMatchObject({
		kind: "destination",
		missing: false,
	});
	const edges = facts.edges.filter(({ to }) => to === "destination:previous");
	expect(edges.map(({ kind }) => kind).sort()).toEqual([
		"item-space",
		"space-outcome",
	]);
	expect(edges.find(({ kind }) => kind === "space-outcome")?.source).toEqual([
		"items",
		"A",
		"lines",
		0,
		"outcome",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"space",
	]);
	expect(edges.find(({ kind }) => kind === "item-space")?.source).toEqual([
		"items",
		"A",
		"lines",
		1,
		"outcome",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"destination",
	]);
});
