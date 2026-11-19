import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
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
			facts.operations.find(({ id }) => id === edge.operationId)?.kind === "line",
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
			"item:101",
			"item:102",
			0,
			0,
			0,
			7,
			0,
		],
		[
			"item:101",
			"item:102",
			0,
			0,
			3,
			7,
			0,
		],
		[
			"item:101",
			"item:102",
			0,
			1,
			0,
			7,
			1,
		],
		[
			"item:101",
			"item:102",
			1,
			0,
			0,
			2,
			1,
		],
		[
			"item:101",
			"item:102",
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
		101,
		"production",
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
				ownerItemUid: 101,
				uid: 2002,
			}),
			[
				...tablePath,
				"available",
			],
		],
		[
			"outcome-condition",
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: 101,
				uid: 2011,
			}),
			[
				...tablePath,
				"roll",
				0,
				"outcome",
				1,
				"available",
			],
		],
		[
			"outcome-condition",
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: 101,
				uid: 2002,
			}),
			[
				...tablePath,
				"roll",
				0,
				"outcome",
				2,
				"available",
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
				from: "item:101",
				to: "space:201",
				kind: "space-outcome",
				annotations: expect.objectContaining({
					chance: 0,
					boardLocal: false,
				}),
			}),
			expect.objectContaining({
				from: "item:101",
				to: "space:201",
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
			"space:201",
			[
				"start",
				"currentSpaceUid",
			],
		],
		[
			"start",
			"space:201",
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
			"space:201",
			"item:101",
			{
				x: 0,
				y: 0,
			},
		],
		[
			"space:201",
			"item:102",
			{
				x: 1,
				y: 0,
			},
		],
		[
			"space:201",
			"item:102",
			{
				x: 2,
				y: 0,
			},
		],
	]);
	expect(facts.edges.some((edge) => edge.from === "item:101" && edge.to === "space:201")).toBe(
		true,
	);
	expect(
		facts.edges.some((edge) => edge.from === "space:201" && edge.to.startsWith("space:")),
	).toBe(false);
});

it("does not invent a template destination from an earlier Space outcome", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				101: itemFn(101, {
					title: "A",
					production: {
						lines: [
							lineFn(507, {
								title: "L",
								description: "L",
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "space",
															space: {
																type: "space",
																spaceUid: 209,
															},
														},
														{
															type: "space-reset",
															spaceUid: 201,
														},
														{
															type: "space",
															space: {
																type: "space",
																spaceUid: 210,
															},
														},
														{
															type: "space-reset",
															spaceUid: 201,
														},
													],
												},
											],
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
			"item:101",
			"space:209",
			0,
		],
		[
			"item:101",
			"space:201",
			1,
		],
		[
			"item:101",
			"space:210",
			2,
		],
		[
			"item:101",
			"space:201",
			3,
		],
	]);
	expect(new Set(outputs.map((edge) => edge.id)).size).toBe(4);
	expect(facts.edges.some((edge) => edge.from === "space:209" || edge.from === "space:210")).toBe(
		false,
	);
});

it("retains an explicit Space target space without treating it as board-local", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				101: itemFn(101, {
					title: "A",
					production: {
						lines: [
							lineFn(507, {
								title: "L",
								description: "L",
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "space-reset",
															spaceUid: 201,
															targetSpaceUid: 207,
														},
													],
												},
											],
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
				}),
			}),
		),
	);
	expect(facts.edges).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:101",
				to: "space:201",
				kind: "space-reset-outcome",
				annotations: expect.objectContaining({
					boardLocal: false,
					outcome: expect.objectContaining({
						targetSpaceUid: 207,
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
				101: itemFn(101, {
					title: "A",
					interval: [
						{
							uid: 801,
							intervalMs: 100,
							...outputFn(102),
						},
					],
				}),
				102: itemFn(102, {
					title: "B",
					interval: [
						{
							uid: 821,
							intervalMs: 100,
							type: "sequence",
							outcome: [],
						},
						{
							uid: 802,
							intervalMs: 100,
							...(expiryLineFn(505, outputFn(101)).outcome ?? {
								type: "sequence",
								outcome: [],
							}),
						},
					],
				}),
			}),
		),
	);
	expect(facts.operations).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				kind: "interval",
				owner: "item:101",
			}),
			expect.objectContaining({
				kind: "interval",
				owner: "item:102",
				data: expect.objectContaining({
					intervalMs: 100,
				}),
			}),
		]),
	);
	expect(facts.edges).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				kind: "interval-item-outcome",
				from: "item:101",
				to: "item:102",
			}),
			expect.objectContaining({
				kind: "interval-item-outcome",
				from: "item:102",
				to: "item:101",
			}),
		]),
	);
});

it("preserves Previous Space as a dynamic destination with separate outcome and transport provenance", () => {
	const config = configFn({
		101: itemFn(101, {
			title: "A",
			production: {
				lines: [
					lineFn(526, {
						title: "return",
						description: "return",
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "space",
													space: "previous",
												},
											],
										},
									],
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
					uid: 4007,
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
												destination: "previous",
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
		101,
		"production",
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
		101,
		"interactions",
		0,
		"dragged",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"destination",
	]);
});
