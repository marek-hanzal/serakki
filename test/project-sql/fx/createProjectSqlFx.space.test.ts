import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { queryGraphFlowFx } from "~/graph/fx/queryGraphFlowFx";
import { GraphFlowQuerySchema } from "~/graph/schema/GraphFlowQuerySchema";
import { createProjectSqlFx } from "~/project-sql/fx/createProjectSqlFx";
import { spaceConfigFn } from "~test/graph/fn/compileGraphFactsFn.test/spaceConfigFn";

it("projects a direct Space pulse through its actual Interval operation and local gate", async () => {
	const source = spaceConfigFn();
	source.spaces[0].interval = [
		{
			uid: "interval",
			type: "sequence",
			intervalMs: 500,
			available: "gate",
			outcome: [
				{
					type: "item",
					subject: "item",
					itemUid: "B",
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
		"spaces",
		0,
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
				from: "space:T",
				to: "item:B",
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
				expect.stringContaining("Space gate"),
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
			owner_id: "space:T",
			outcome_index: 0,
			set_index: null,
			roll_index: null,
			item_uid: "B",
			gate: "gate",
		});
	} finally {
		await Effect.runPromise(sql.closeFx);
	}
});
