import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Clock, Effect } from "effect";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { queryGraphFlowFx } from "~/graph/fx/queryGraphFlowFx";
import { GraphFlowQuerySchema } from "~/graph/schema/GraphFlowQuerySchema";
import type { GraphOperationIndex } from "~/graph/type/GraphOperationIndex";
import {
	configFn,
	expiryLineFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "../fn/compileGraphFactsFn.test/fixtures";

const materialFn = (itemUid: string) => ({
	type: "materials",
	query: queryFn(itemUid),
	mode: "consume",
	quantity: 1,
});
const readFn = (
	index: GraphOperationIndex,
	from: string,
	to: string,
	options: Record<string, unknown> = {},
) =>
	Effect.runPromise(
		queryGraphFlowFx(
			index,
			GraphFlowQuerySchema.parse({
				from,
				to,
				...options,
			}),
		),
	);

it("keeps each production input bound to its own outputs and never follows owners, rules or reverse edges", async () => {
	const config = configFn(
		{
			factory: itemFn("factory", {
				conditions: [
					...constantConditions.conditions,
					{
						uid: "marker-condition",
						title: "Marker condition",
						ruleSets: [
							{
								uid: "marker-guard",
								title: "Marker guard",
								rules: [
									{
										type: "range",
										min: 1,
										query: queryFn("marker"),
									},
								],
								not: false,
							},
						],
					},
				],

				lines: [
					lineFn("recycle", {
						input: [
							materialFn("raw"),
						],
						outcome: outputFn("scrap"),
					}),
					lineFn("smelt", {
						input: [
							materialFn("fuel"),
						],
						outcome: {
							type: "roll-set",
							sets: [
								{
									...outputFn("product").sets[0],
									enable: "marker-condition",
								},
							],
						},
					}),
				],
			}),
			raw: itemFn("raw"),
			scrap: itemFn("scrap"),
			fuel: itemFn("fuel"),
			product: itemFn("product"),
			marker: itemFn("marker"),
		},
		{},
	);
	const index = compileGraphOperationIndexFn(compileGraphFactsFn(prepareGameConfigFn(config)));
	for (const [from, to] of [
		[
			"raw",
			"product",
		],
		[
			"raw",
			"factory",
		],
		[
			"marker",
			"product",
		],
		[
			"product",
			"fuel",
		],
	])
		expect(await readFn(index, `item:${from}`, `item:${to}`)).toMatchObject({
			status: "no",
			truncated: false,
			flows: [],
		});
	const consumed = await readFn(index, "item:raw", "item:scrap");
	expect(consumed.flows[0].steps).toHaveLength(1);
	expect(consumed.flows[0].steps[0]).toMatchObject({
		operationId: '["line","recycle"]',
		evidence: {
			fromRole: "input",
			participants: [
				"item:factory",
				"item:raw",
			],
		},
	});
	const produced = await readFn(index, "item:factory", "item:product");
	expect(produced.flows[0].steps[0].evidence.participants).toEqual([
		"item:factory",
		"item:fuel",
	]);
	expect(
		produced.flows[0].steps[0].evidence.facts.some((note) =>
			note.includes(
				JSON.stringify(
					readGraphLogicIdFn({
						kind: "condition",
						ownerItemUid: "factory",
						uid: "marker-condition",
					}),
				),
			),
		),
	).toBe(true);
});

it("follows interaction replacement and expiry through exact operations", async () => {
	const config = configFn({
		match: itemFn("match", {
			lines: [
				{
					uid: "interaction-line:045b153df4c09550c2f23ad4:target",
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
												itemUid: "lit",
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
					uid: "interaction-line:045b153df4c09550c2f23ad4:dragged",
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
					uid: "interaction:045b153df4c09550c2f23ad4",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "unlit",
					},
					dragged: [
						{
							lineUid: "interaction-line:045b153df4c09550c2f23ad4:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:045b153df4c09550c2f23ad4:target",
							weight: 1,
						},
					],
				},
			],
		}),
		unlit: itemFn("unlit"),
		lit: itemFn("lit", {
			lines: [
				expiryLineFn("lit-expiry", outputFn("ash")),
			],
			lifetime: {
				durationMs: 1000,
				lines: [
					{
						lineUid: "lit-expiry",
						weight: 1,
					},
				],
			},
		}),
		ash: itemFn("ash"),
		portal: itemFn("portal", {
			lines: [
				{
					uid: "interaction-line:40bda70f6b034c4349e77a9b:target",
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
												itemUid: "ash",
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
					uid: "interaction-line:40bda70f6b034c4349e77a9b:dragged",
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
			interactions: [
				{
					uid: "interaction:40bda70f6b034c4349e77a9b",
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: [
						{
							lineUid: "interaction-line:40bda70f6b034c4349e77a9b:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:40bda70f6b034c4349e77a9b:target",
							weight: 1,
						},
					],
				},
			],
		}),
	});
	const index = compileGraphOperationIndexFn(compileGraphFactsFn(prepareGameConfigFn(config)));
	const result = await readFn(index, "item:unlit", "item:ash");
	const chain = result.flows.find(({ nodes }) => nodes.length === 3 && nodes[1] === "item:lit");
	if (chain === undefined) throw new Error("Missing Apply replacement and Lifetime chain.");
	expect(chain.nodes).toEqual([
		"item:unlit",
		"item:lit",
		"item:ash",
	]);
	expect(chain.steps.map((step) => step.kind)).toEqual([
		"line",
		"line",
	]);
	expect(chain.steps[0].evidence).toMatchObject({
		fromRole: "target",
		output: "replacement",
		participants: [
			"item:match",
			"item:unlit",
		],
	});
	expect(
		index.operations.find(({ operation }) => operation.id === chain.steps[0].operationId)
			?.operation,
	).toMatchObject({
		owner: "item:match",
		execution: {
			type: "interaction",
			interactionOn: "apply",
			interactionBranch: "target",
		},
	});
	expect(
		index.operations.find(({ operation }) => operation.id === chain.steps[1].operationId)
			?.operation,
	).toMatchObject({
		owner: "item:lit",
		execution: {
			type: "lifetime",
		},
	});
	const direct = result.flows.find(({ nodes }) => nodes.length === 2);
	expect(direct?.nodes).toEqual([
		"item:unlit",
		"item:ash",
	]);
	expect(direct?.steps[0]).toMatchObject({
		owner: "item:portal",
		evidence: {
			fromRole: "source",
			output: "replacement",
		},
	});
	expect(
		index.operations.find(({ operation }) => operation.id === direct?.steps[0].operationId)
			?.operation,
	).toMatchObject({
		owner: "item:portal",
		data: {
			uid: "interaction-line:40bda70f6b034c4349e77a9b:target",
		},
		selfItemUids: [
			"portal",
		],
		execution: {
			type: "interaction",
			sourceUid: "interaction:40bda70f6b034c4349e77a9b",
			interactionOn: "receive",
			interactionBranch: "target",
		},
	});
	expect((await readFn(index, "item:match", "item:lit")).status).toBe("yes");
	expect((await readFn(index, "item:lit", "item:unlit")).status).toBe("no");
	// Transport moves an unspecified incoming instance; it never converts the receiver into that space.
	expect((await readFn(index, "item:portal", "space:room-9")).status).toBe("no");
	expect((await readFn(index, "item:unlit", "space:room-9")).status).toBe("no");
});

it("keeps disabled, zero-chance, missing and parallel authored output occurrences discoverable", async () => {
	const chanceFn = (chance: number) => ({
		...outputFn("B").sets[0].roll[0],
		chance,
	});
	const config = configFn({
		A: itemFn("A", {
			lines: [
				expiryLineFn("A-expiry", outputFn("B")),
				lineFn("disabled", {
					enable: "condition:never",
					outcome: outputFn("missing"),
				}),
				lineFn("parallel", {
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								...constantOutcomeConditions,
								roll: [
									chanceFn(0),
									chanceFn(0.25),
								],
							},
						],
					},
				}),
			],
			lifetime: {
				durationMs: 1000,
			},
			interval: {
				intervalMs: 1000,
			},
		}),
		B: itemFn("B"),
	});
	const index = compileGraphOperationIndexFn(compileGraphFactsFn(prepareGameConfigFn(config)));
	expect((await readFn(index, "item:A", "item:missing")).status).toBe("yes");
	const result = await readFn(index, "item:A", "item:B");
	expect(result.flows).toHaveLength(3);
	expect(
		result.flows.filter((flow) => flow.steps[0].operationId === '["line","parallel"]'),
	).toHaveLength(2);
	// Returned projections must not retain aliases into the reusable snapshot.
	Reflect.apply(Array.prototype.push, result.flows[0].steps[0].evidence.participants, [
		"corrupted",
	]);
	expect(
		(await readFn(index, "item:A", "item:B")).flows[0].steps[0].evidence.participants,
	).not.toContain("corrupted");
	await expect(readFn(index, "item:unknown", "item:B")).rejects.toMatchObject({
		reason: "missing-node",
	});
});

it("reports incomplete absence and omitted alternatives under operation depth, expansion and result budgets", async () => {
	const config = configFn({
		A: itemFn("A", {
			lines: [
				lineFn("ab", {
					outcome: outputFn("B"),
				}),
				lineFn("ab2", {
					outcome: outputFn("B"),
				}),
			],
		}),
		B: itemFn("B", {
			lines: [
				lineFn("bc", {
					outcome: outputFn("C"),
				}),
			],
		}),
		C: itemFn("C"),
	});
	const index = compileGraphOperationIndexFn(compileGraphFactsFn(prepareGameConfigFn(config)));
	expect(
		await readFn(index, "item:A", "item:C", {
			maxDepth: 1,
		}),
	).toMatchObject({
		status: "unknown",
		truncated: true,
		reasons: [
			"depth",
		],
		flows: [],
	});
	expect(
		await readFn(index, "item:A", "item:C", {
			maxExpansions: 1,
		}),
	).toMatchObject({
		status: "unknown",
		truncated: true,
		reasons: [
			"expansions",
		],
	});
	expect(
		(
			await readFn(index, "item:A", "item:C", {
				operationKinds: [
					"interaction",
				],
			})
		).status,
	).toBe("no");
	const timed = await Effect.runPromise(
		Effect.gen(function* () {
			const clock = yield* Clock.Clock;
			let reads = 0;
			return yield* queryGraphFlowFx(
				index,
				GraphFlowQuerySchema.parse({
					from: "item:A",
					to: "item:C",
					timeoutMs: 1,
				}),
			).pipe(
				Effect.provideService(Clock.Clock, {
					currentTimeMillis: Effect.sync(() => reads++ * 2),
					currentTimeMillisUnsafe: () => reads++ * 2,
					currentTimeNanos: clock.currentTimeNanos,
					currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
					monotonicTimeNanos: clock.monotonicTimeNanos,
					monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
					sleep: (duration) => clock.sleep(duration),
				}),
			);
		}),
	);
	expect(timed).toMatchObject({
		status: "unknown",
		truncated: true,
		reasons: [
			"timeout",
		],
		expansions: 0,
	});
});
