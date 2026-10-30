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

it("does not collapse repeated drops or lose rules inside zero-chance Space and Space outcomes", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(adversarialConfigFn()));
	const outputs = facts.edges.filter((edge) => edge.kind === "line-item-outcome");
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
			undefined,
		],
		[
			"item:A",
			"item:B",
			1,
			0,
			0,
			2,
			undefined,
		],
		[
			"item:A",
			"item:B",
			0,
			0,
			0,
			1,
			undefined,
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
		0,
	];
	const rules = facts.edges.filter((edge) => edge.kind === "rule-reference");
	for (const path of [
		[
			...tablePath,
			"rules",
			0,
			"when",
			0,
			"query",
			"selector",
			"itemUid",
		],
		[
			...tablePath,
			"roll",
			0,
			"outcome",
			1,
			"rules",
			0,
			"when",
			0,
			"query",
			"selector",
			"itemUid",
		],
		[
			...tablePath,
			"roll",
			0,
			"outcome",
			2,
			"rules",
			0,
			"when",
			1,
			"query",
			"selector",
			"itemUid",
		],
	])
		expect(rules).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					source: path,
					to: "item:B",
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
							outcome: [
								{
									rules: [],
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "space",
													space: {
														type: "space",
														spaceUid: "room-7",
													},
													rules: [],
												},
												{
													type: "space-reset",
													spaceUid: "T",
													rules: [],
												},
												{
													type: "space",
													space: {
														type: "space",
														spaceUid: "room-8",
													},
													rules: [],
												},
												{
													type: "space-reset",
													spaceUid: "T",
													rules: [],
												},
											],
										},
									],
								},
							],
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
							outcome: [
								{
									rules: [],
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "space-reset",
													spaceUid: "T",
													targetSpaceUid: "room-12",
													rules: [],
												},
											],
										},
									],
								},
							],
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
					},
					lines: [
						lineFn("L", {
							trigger: "clock-interval",
							weight: 3,
							outcome: outputFn("B"),
						}),
					],
				}),
				B: itemFn("B", {
					lines: [
						expiryLineFn("B-expiry", outputFn("A")),
					],
					lifetime: {
						rules: [],
						durationMs: 100,
						enable: false,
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
				data: expect.objectContaining({
					trigger: "clock-interval",
					weight: 3,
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
				lineFn("return", {
					outcome: [
						{
							rules: [],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "space",
											space: "previous",
											rules: [],
										},
									],
								},
							],
						},
					],
				}),
			],
			merge: [
				{
					action: "space",
					space: "previous",
					effect: "keep",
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
		"merge-space",
		"space-outcome",
	]);
	expect(edges.find(({ kind }) => kind === "space-outcome")?.source).toEqual([
		"items",
		"A",
		"lines",
		0,
		"outcome",
		0,
		"roll",
		0,
		"outcome",
		0,
		"space",
	]);
	expect(edges.find(({ kind }) => kind === "merge-space")?.source).toEqual([
		"items",
		"A",
		"merge",
		0,
		"space",
	]);
});
