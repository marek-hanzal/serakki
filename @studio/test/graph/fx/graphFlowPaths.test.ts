import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { queryGraphFlowFx } from "~studio/graph/fx/queryGraphFlowFx";
import { GraphFlowQuerySchema } from "~studio/graph/schema/GraphFlowQuerySchema";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "../fn/compileGraphFactsFn.test/fixtures";

const readFn = (items: Record<number, unknown>, from: number, to: number, options = {}) =>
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
			101: itemFn(101, {
				title: "A",
				interactions: [
					{
						uid: 9001,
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
													itemUid: 103,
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
			102: itemFn(102, {
				title: "B",
			}),
			103: itemFn(103, {
				title: "C",
				production: {
					lines: [
						lineFn(601, {
							title: "reuse",
							description: "reuse",
							input: [
								{
									type: "materials",
									query: queryFn(101),
									quantity: 1,
								},
							],
							outcome: outputFn(104),
						}),
					].map((line) => ({
						...line,
						uid: line.uid,
						runtimeMs: 0,
						ui: "default",
					})),
				},
			}),
			104: itemFn(104, {
				title: "D",
			}),
		},
		101,
		104,
	);
	expect(result.flows.map((flow) => flow.nodes)).toContainEqual([
		"item:101",
		"item:103",
		"item:104",
	]);
	expect(result.flows.map((flow) => flow.steps.length)).toEqual([
		1,
		2,
	]);
});

it("returns shortest paths first, preserves parallel operations and never revisits a path node", async () => {
	const items = {
		101: itemFn(101, {
			title: "A",
			production: {
				lines: [
					lineFn(602, {
						title: "ab",
						description: "ab",
						outcome: outputFn(102),
					}),
					lineFn(603, {
						title: "ad",
						description: "ad",
						outcome: outputFn(104),
					}),
					lineFn(604, {
						title: "ad2",
						description: "ad2",
						outcome: outputFn(104),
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
					lineFn(605, {
						title: "ba",
						description: "ba",
						outcome: outputFn(101),
					}),
					lineFn(606, {
						title: "bd",
						description: "bd",
						outcome: outputFn(104),
					}),
				].map((line) => ({
					...line,
					uid: line.uid,
					runtimeMs: 0,
					ui: "default",
				})),
			},
		}),
		104: itemFn(104, {
			title: "D",
		}),
		132: itemFn(132, {
			title: "absent",
		}),
	};
	const all = await readFn(items, 101, 104);
	expect(all.flows.map((flow) => flow.steps.map((step) => step.operationId))).toEqual([
		[
			JSON.stringify([
				"production",
				603,
			]),
		],
		[
			JSON.stringify([
				"production",
				604,
			]),
		],
		[
			JSON.stringify([
				"production",
				602,
			]),
			JSON.stringify([
				"production",
				606,
			]),
		],
	]);
	expect(all.truncated).toBe(false);
	const absent = await readFn(items, 101, 132);
	expect(absent.status).toBe("no");
	const same = await readFn(items, 101, 101);
	expect(same).toMatchObject({
		flows: [
			{
				nodes: [
					"item:101",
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
		101: itemFn(101, {
			title: "A",
			production: {
				lines: [
					lineFn(602, {
						title: "ab",
						description: "ab",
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
					lineFn(605, {
						title: "ba",
						description: "ba",
						outcome: outputFn(101),
					}),
					lineFn(607, {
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
	};
	expect(
		await readFn(items, 101, 103, {
			limit: 1,
		}),
	).toMatchObject({
		status: "yes",
		truncated: false,
		reasons: [],
	});
	const parallel = {
		...items,
		101: itemFn(101, {
			title: "A",
			production: {
				lines: [
					lineFn(602, {
						title: "ab",
						description: "ab",
						outcome: outputFn(102),
					}),
					lineFn(608, {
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
	};
	const partial = await readFn(parallel, 101, 103, {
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
