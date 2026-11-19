import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { queryGraphFlowFx } from "~studio/graph/fx/queryGraphFlowFx";
import { GraphFlowQuerySchema } from "~studio/graph/schema/GraphFlowQuerySchema";
import { createProjectSqlFx } from "~studio/project-sql/fx/createProjectSqlFx";
import { configFn, itemFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";

it("projects a direct Item pulse through its actual Interval operation and local gate", async () => {
	const source = configFn({
		105: itemFn(105, {
			title: "T",
			conditions: [
				{
					uid: 7301,
					title: "Item gate",
					root: {
						type: "time",
						min: 600,
						max: 900,
					},
				},
			],
		}),
		102: itemFn(102, {
			title: "B",
		}),
	});
	source.items[105].interval = [
		{
			uid: 801,
			type: "sequence",
			intervalMs: 500,
			available: 7301,
			outcome: [
				{
					type: "item",
					subject: "item",
					itemUid: 102,
					placement: "drop",
					quantity: {
						min: 1,
						max: 1,
					},
				},
			],
		},
	];
	const config = prepareGameConfigFn(source);
	const facts = compileGraphFactsFn(config);
	const edge = facts.edges.find(({ kind }) => kind === "interval-item-outcome");
	expect(edge?.source).toEqual([
		"items",
		105,
		"interval",
		0,
		"outcome",
		0,
		"itemUid",
	]);
	const flow = await Effect.runPromise(
		queryGraphFlowFx(
			compileGraphOperationIndexFn(facts),
			GraphFlowQuerySchema.parse({
				from: "item:105",
				to: "item:102",
				operationKinds: [
					"interval",
				],
			}),
		),
	);
	expect(flow.flows[0]?.steps[0]).toMatchObject({
		kind: "interval",
		operationId: edge?.operationId,
		evidence: {
			scheduling: {
				kind: "interval",
				intervalSeconds: 0.5,
			},
			facts: expect.arrayContaining([
				expect.stringContaining("Item gate"),
			]),
		},
	});
	const sql = await Effect.runPromise(createProjectSqlFx());
	try {
		await Effect.runPromise(
			sql.handleFx({
				requestId: 1,
				kind: "publish",
				source: {
					projectId: "direct-pulse",
					revision: 1,
					config,
				},
			}),
		);
		const text = await Effect.runPromise(
			sql.handleFx({
				requestId: 2,
				kind: "query",
				format: "jsonl",
				query: `SELECT o.owner_id,o.outcome_index,o.set_index,o.roll_index,o.item_uid,
				json_extract(g.json,'$.data.available') AS gate
				FROM outcomes o JOIN graph_operations g ON g.id=o.operation_id WHERE g.kind='interval'`,
				params: [],
			}),
		);
		expect(JSON.parse(text)).toEqual({
			owner_id: "item:105",
			outcome_index: 0,
			set_index: null,
			roll_index: null,
			item_uid: 102,
			gate: 7301,
		});
	} finally {
		await Effect.runPromise(sql.closeFx);
	}
});
