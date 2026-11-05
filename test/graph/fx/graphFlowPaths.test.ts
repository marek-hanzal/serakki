import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { queryGraphFlowFx } from "~/graph/fx/queryGraphFlowFx";
import { GraphFlowQuerySchema } from "~/graph/schema/GraphFlowQuerySchema";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "../fn/compileGraphFactsFn.test/fixtures";

const readFn = (items: Record<string, unknown>, from: string, to: string, options = {}) =>
	Effect.runPromise(
		queryGraphFlowFx(
			compileGraphOperationIndexFn(compileGraphFactsFn(prepareGameConfigFn(configFn(items)))),
			GraphFlowQuerySchema.parse({
				from: `item:${from}`,
				to: `item:${to}`,
				...options,
			}),
		),
	);

it("reports authored paths even when a later operation names an earlier consumed participant", async () => {
	const result = await readFn(
		{
			A: itemFn("A", {
				interactions: [
					{
						uid: "interaction:f96006943641dcb92b3ca990",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "B",
						},
						dragged: [
							{
								line: {
									uid: "interaction-line:f96006943641dcb92b3ca990:dragged",
									title: "dragged Apply/Receive",
									input: [],
									outcome: {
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
								},
								weight: 1,
							},
						],
						receiver: [
							{
								line: {
									uid: "interaction-line:f96006943641dcb92b3ca990:target",
									title: "target Apply/Receive",
									input: [],
									outcome: {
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
																itemUid: "C",
															},
														],
													},
												],
											},
										],
									},
								},
								weight: 1,
							},
						],
					},
				],
			}),
			B: itemFn("B"),
			C: itemFn("C", {
				production: {
					maxQueueSize: 1,
					lines: [
						lineFn("reuse", {
							input: [
								{
									type: "materials",
									mode: "consume",
									query: queryFn("A"),
									quantity: 1,
								},
							],
							outcome: outputFn("D"),
						}),
					].map((line) => ({
						uid: line.uid,
						line,
						runtimeMs: 0,
						default: false,
						ui: "default",
					})),
				},
			}),
			D: itemFn("D"),
		},
		"A",
		"D",
	);
	expect(result.flows.map((flow) => flow.nodes)).toContainEqual([
		"item:A",
		"item:C",
		"item:D",
	]);
	expect(result.flows.map((flow) => flow.steps.length)).toEqual([
		1,
		2,
	]);
});

it("returns shortest paths first, preserves parallel operations and never revisits a path node", async () => {
	const items = {
		A: itemFn("A", {
			production: {
				maxQueueSize: 1,
				lines: [
					lineFn("ab", {
						outcome: outputFn("B"),
					}),
					lineFn("ad", {
						outcome: outputFn("D"),
					}),
					lineFn("ad2", {
						outcome: outputFn("D"),
					}),
				].map((line) => ({
					uid: line.uid,
					line,
					runtimeMs: 0,
					default: false,
					ui: "default",
				})),
			},
		}),
		B: itemFn("B", {
			production: {
				maxQueueSize: 1,
				lines: [
					lineFn("ba", {
						outcome: outputFn("A"),
					}),
					lineFn("bd", {
						outcome: outputFn("D"),
					}),
				].map((line) => ({
					uid: line.uid,
					line,
					runtimeMs: 0,
					default: false,
					ui: "default",
				})),
			},
		}),
		D: itemFn("D"),
		absent: itemFn("absent"),
	};
	const all = await readFn(items, "A", "D");
	expect(all.flows.map((flow) => flow.steps.map((step) => step.operationId))).toEqual([
		[
			JSON.stringify([
				"line-execution",
				JSON.stringify([
					"production",
					"ad2",
				]),
			]),
		],
		[
			JSON.stringify([
				"line-execution",
				JSON.stringify([
					"production",
					"ad",
				]),
			]),
		],
		[
			JSON.stringify([
				"line-execution",
				JSON.stringify([
					"production",
					"ab",
				]),
			]),
			JSON.stringify([
				"line-execution",
				JSON.stringify([
					"production",
					"bd",
				]),
			]),
		],
	]);
	expect(all.truncated).toBe(false);
	const absent = await readFn(items, "A", "absent");
	expect(absent.status).toBe("no");
	const same = await readFn(items, "A", "A");
	expect(same).toMatchObject({
		flows: [
			{
				nodes: [
					"item:A",
				],
				steps: [],
			},
		],
		expansions: 0,
		truncated: false,
	});
});

it("marks a result limit only when further candidates remain", async () => {
	const items = {
		A: itemFn("A", {
			production: {
				maxQueueSize: 1,
				lines: [
					lineFn("ab", {
						outcome: outputFn("B"),
					}),
				].map((line) => ({
					uid: line.uid,
					line,
					runtimeMs: 0,
					default: false,
					ui: "default",
				})),
			},
		}),
		B: itemFn("B", {
			production: {
				maxQueueSize: 1,
				lines: [
					lineFn("ba", {
						outcome: outputFn("A"),
					}),
					lineFn("bc", {
						outcome: outputFn("C"),
					}),
				].map((line) => ({
					uid: line.uid,
					line,
					runtimeMs: 0,
					default: false,
					ui: "default",
				})),
			},
		}),
		C: itemFn("C"),
	};
	expect(
		await readFn(items, "A", "C", {
			limit: 1,
		}),
	).toMatchObject({
		status: "yes",
		truncated: false,
		reasons: [],
	});
	const parallel = {
		...items,
		A: itemFn("A", {
			production: {
				maxQueueSize: 1,
				lines: [
					lineFn("ab", {
						outcome: outputFn("B"),
					}),
					lineFn("ab2", {
						outcome: outputFn("B"),
					}),
				].map((line) => ({
					uid: line.uid,
					line,
					runtimeMs: 0,
					default: false,
					ui: "default",
				})),
			},
		}),
	};
	const partial = await readFn(parallel, "A", "C", {
		limit: 1,
	});
	expect(partial).toMatchObject({
		status: "yes",
		truncated: true,
		reasons: [
			"limit",
		],
	});
	expect(partial.flows).toHaveLength(1);
});
