import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Clock, Effect } from "effect";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { queryGraphFlowFx } from "~studio/graph/fx/queryGraphFlowFx";
import { GraphFlowQuerySchema } from "~studio/graph/schema/GraphFlowQuerySchema";
import type { GraphOperationIndex } from "~studio/graph/type/GraphOperationIndex";
import {
	configFn,
	expiryLineFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "../fn/compileGraphFactsFn.test/fixtures";

const materialFn = (itemUid: number) => ({
	type: "materials",
	query: queryFn(itemUid),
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
			108: itemFn(108, {
				title: "factory",
				conditions: [
					...timeConditions({
						daytime: 100464,
						daytimeRuleSet: 100465,
						nighttime: 100466,
						nighttimeRuleSet: 100467,
					}).conditions,
					{
						uid: 2014,
						title: "Marker condition",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: 3102,
							title: "Marker guard",
							children: [
								{
									type: "range",
									min: 1,
									query: queryFn(112),
								},
							],
							not: false,
						},
					},
				],

				production: {
					lines: [
						lineFn(525, {
							title: "recycle",
							description: "recycle",
							input: [
								materialFn(121),
							],
							outcome: outputFn(124),
						}),
						lineFn(529, {
							title: "smelt",
							description: "smelt",
							input: [
								materialFn(109),
							],
							outcome: {
								type: "roll-set",
								sets: [
									{
										...outputFn(119).sets[0],
										available: 2014,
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
			121: itemFn(121, {
				title: "raw",
			}),
			124: itemFn(124, {
				title: "scrap",
			}),
			109: itemFn(109, {
				title: "fuel",
			}),
			119: itemFn(119, {
				title: "product",
			}),
			112: itemFn(112, {
				title: "marker",
			}),
		},
		{},
	);
	const index = compileGraphOperationIndexFn(compileGraphFactsFn(prepareGameConfigFn(config)));
	for (const [from, to] of [
		[
			121,
			119,
		],
		[
			121,
			108,
		],
		[
			112,
			119,
		],
		[
			119,
			109,
		],
	])
		expect(await readFn(index, `item:${from}`, `item:${to}`)).toMatchObject({
			status: "no",
			truncated: false,
			flows: [],
		});
	const consumed = await readFn(index, "item:121", "item:124");
	expect(consumed.flows[0].steps).toHaveLength(1);
	expect(consumed.flows[0].steps[0]).toMatchObject({
		operationId: JSON.stringify([
			"production",
			525,
		]),
		evidence: {
			fromRole: "input",
			participants: [
				"item:108",
				"item:121",
			],
		},
	});
	const produced = await readFn(index, "item:108", "item:119");
	expect(produced.flows[0].steps[0].evidence.participants).toEqual([
		"item:108",
		"item:109",
	]);
	expect(
		produced.flows[0].steps[0].evidence.facts.some((note) =>
			note.includes(
				JSON.stringify(
					readGraphLogicIdFn({
						kind: "condition",
						ownerItemUid: 108,
						uid: 2014,
					}),
				),
			),
		),
	).toBe(true);
});

it("follows interaction replacement and expiry through exact operations", async () => {
	const config = configFn({
		113: itemFn(113, {
			title: "match",
			interactions: [
				{
					uid: 4001,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: 127,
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
												itemUid: 111,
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
		127: itemFn(127, {
			title: "unlit",
		}),
		111: itemFn(111, {
			title: "lit",
			interval: [
				{
					uid: 802,
					intervalMs: 1000,
					...(expiryLineFn(519, outputFn(107)).outcome ?? {
						type: "sequence",
						outcome: [],
					}),
				},
			],
		}),
		107: itemFn(107, {
			title: "ash",
		}),
		118: itemFn(118, {
			title: "portal",
			interactions: [
				{
					uid: 4003,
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
												itemUid: 107,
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
	const index = compileGraphOperationIndexFn(compileGraphFactsFn(prepareGameConfigFn(config)));
	const result = await readFn(index, "item:127", "item:107", {
		limit: 20,
	});
	const chain = result.flows.find(
		({ nodes, steps }) =>
			nodes.length === 3 && nodes[1] === "item:111" && steps[1].kind === "interval",
	);
	if (chain === undefined) throw new Error("Missing Apply replacement and Lifetime chain.");
	expect(chain.nodes).toEqual([
		"item:127",
		"item:111",
		"item:107",
	]);
	expect(chain.steps.map((step) => step.kind)).toEqual([
		"interaction-branch",
		"interval",
	]);
	expect(chain.steps[0].evidence).toMatchObject({
		fromRole: "target",
		output: "replacement",
		participants: [
			"item:113",
			"item:127",
		],
	});
	expect(
		index.operations.find(({ operation }) => operation.id === chain.steps[0].operationId)
			?.operation,
	).toMatchObject({
		owner: "item:113",
		kind: "interaction-branch",
		interaction: {
			on: "apply",
		},
		branch: "receiver",
	});
	expect(
		index.operations.find(({ operation }) => operation.id === chain.steps[1].operationId)
			?.operation,
	).toMatchObject({
		owner: "item:111",
		kind: "interval",
	});
	const direct = result.flows.find(({ nodes }) => nodes.length === 2);
	expect(direct?.nodes).toEqual([
		"item:127",
		"item:107",
	]);
	expect(direct?.steps[0]).toMatchObject({
		owner: "item:118",
		evidence: {
			fromRole: "source",
			output: "replacement",
		},
	});
	expect(
		index.operations.find(({ operation }) => operation.id === direct?.steps[0].operationId)
			?.operation,
	).toMatchObject({
		owner: "item:118",
		kind: "interaction-branch",
		interaction: {
			uid: 4003,
			on: "receive",
		},
		branch: "receiver",
		selfItemUids: [
			118,
		],
	});
	expect((await readFn(index, "item:113", "item:111")).status).toBe("yes");
	expect((await readFn(index, "item:111", "item:127")).status).toBe("no");
	// Transport moves an unspecified incoming instance; it never converts the receiver into that space.
	expect((await readFn(index, "item:118", "space:211")).status).toBe("no");
	expect((await readFn(index, "item:127", "space:211")).status).toBe("no");
});

it("keeps disabled, zero-chance, missing and parallel authored output occurrences discoverable", async () => {
	const chanceFn = (chance: number) => ({
		...outputFn(102).sets[0].roll[0],
		chance,
	});
	const config = configFn({
		101: itemFn(101, {
			title: "A",
			production: {
				lines: [
					{
						...lineFn(515, {
							title: "disabled",
							description: "disabled",
							outcome: outputFn(114),
						}),
						uid: 531,
						runWhile: 100406,
						runtimeMs: 0,
					},
				],
			},
			interval: [
				{
					uid: 801,
					intervalMs: 1000,
					type: "roll-set",
					sets: [
						{
							...outputFn(102).sets[0],
							weight: 1,
						},
						{
							type: "roll",
							roll: [
								chanceFn(0),
								chanceFn(0.25),
							],
							weight: 1,
						},
					],
				},
				{
					uid: 802,
					intervalMs: 1000,
					type: "sequence",
					outcome: [],
				},
			],
		}),
		102: itemFn(102, {
			title: "B",
		}),
	});
	const index = compileGraphOperationIndexFn(compileGraphFactsFn(prepareGameConfigFn(config)));
	expect((await readFn(index, "item:101", "item:114")).status).toBe("yes");
	const result = await readFn(index, "item:101", "item:102");
	expect(result.flows).toHaveLength(3);
	expect(new Set(result.flows.map((flow) => flow.steps[0].operationId)).size).toBe(1);
	// Returned projections must not retain aliases into the reusable snapshot.
	Reflect.apply(Array.prototype.push, result.flows[0].steps[0].evidence.participants, [
		"corrupted",
	]);
	expect(
		(await readFn(index, "item:101", "item:102")).flows[0].steps[0].evidence.participants,
	).not.toContain("corrupted");
	await expect(readFn(index, "item:126", "item:102")).rejects.toMatchObject({
		reason: "missing-node",
	});
});

it("reports incomplete absence and omitted alternatives under operation depth, expansion and result budgets", async () => {
	const config = configFn({
		101: itemFn(101, {
			title: "A",
			production: {
				lines: [
					lineFn(509, {
						title: "ab",
						description: "ab",
						outcome: outputFn(102),
					}),
					lineFn(510, {
						title: "ab2",
						description: "ab2",
						outcome: outputFn(102),
					}),
				].map((line) => ({
					...line,
					uid: line.uid,
					runtimeMs: 0,
					ui: "default",
				})),
			},
		}),
		102: itemFn(102, {
			title: "B",
			production: {
				lines: [
					lineFn(513, {
						title: "bc",
						description: "bc",
						outcome: outputFn(103),
					}),
				].map((line) => ({
					...line,
					uid: line.uid,
					runtimeMs: 0,
					ui: "default",
				})),
			},
		}),
		103: itemFn(103, {
			title: "C",
		}),
	});
	const index = compileGraphOperationIndexFn(compileGraphFactsFn(prepareGameConfigFn(config)));
	expect(
		await readFn(index, "item:101", "item:103", {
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
		await readFn(index, "item:101", "item:103", {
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
			await readFn(index, "item:101", "item:103", {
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
					from: "item:101",
					to: "item:103",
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
