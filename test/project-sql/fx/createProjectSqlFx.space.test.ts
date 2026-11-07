import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { queryGraphFlowFx } from "~/graph/fx/queryGraphFlowFx";
import { GraphFlowQuerySchema } from "~/graph/schema/GraphFlowQuerySchema";
import { createProjectSqlFx } from "~/project-sql/fx/createProjectSqlFx";
import { spaceConfigFn } from "~test/graph/fn/compileGraphFactsFn.test/spaceConfigFn";

it("joins Space Lines, local logic and candidate uses without rebinding equal Item UIDs", async () => {
	const sql = await Effect.runPromise(createProjectSqlFx());
	try {
		await Effect.runPromise(
			sql.handleFx({
				requestId: 1,
				kind: "publish",
				source: {
					projectId: "space-sql",
					revision: 1,
					config: prepareGameConfigFn(spaceConfigFn()),
				},
			}),
		);
		const text = await Effect.runPromise(
			sql.handleFx({
				requestId: 2,
				kind: "query",
				format: "jsonl",
				query: `SELECT l.owner_id,l.item_uid,l.owner_space_uid,l.uid,c.title AS gate,u.use_type,u.runtime_ms,u.is_default,u.weight,
		 (SELECT count(*) FROM line_inputs i WHERE i.line_uid=l.uid AND i.owner_id=l.owner_id) AS inputs,
		 (SELECT count(*) FROM outcomes o WHERE o.operation_id=u.operation_id AND o.owner_id=l.owner_id) AS outcomes
		 FROM lines l JOIN line_uses u ON u.owner_id=l.owner_id AND u.line_uid=l.uid
		 JOIN conditions c ON c.owner_id=u.owner_id AND c.uid=u.available_condition_uid WHERE l.owner_id='space:T' ORDER BY u.use_type`,
				params: [],
			}),
		);
		expect(
			text
				.trim()
				.split("\n")
				.map((row) => JSON.parse(row)),
		).toEqual([
			{
				owner_id: "space:T",
				item_uid: null,
				owner_space_uid: "T",
				uid: "space-line:interval",
				gate: "Space gate",
				use_type: "interval",
				runtime_ms: null,
				is_default: null,
				weight: 5,
				inputs: 2,
				outcomes: 1,
			},
			{
				owner_id: "space:T",
				item_uid: null,
				owner_space_uid: "T",
				uid: "space-line:lifetime:2",
				gate: "Space gate",
				use_type: "interval",
				runtime_ms: null,
				is_default: null,
				weight: 7,
				inputs: 2,
				outcomes: 1,
			},
			{
				owner_id: "space:T",
				item_uid: null,
				owner_space_uid: "T",
				uid: "space-line",
				gate: "Space gate",
				use_type: "reaction",
				runtime_ms: null,
				is_default: null,
				weight: 3,
				inputs: 2,
				outcomes: 1,
			},
		]);
		const schema = await Effect.runPromise(
			sql.handleFx({
				requestId: 3,
				kind: "schema",
			}),
		);
		expect(schema).toContain("owner_space_uid");
	} finally {
		await Effect.runPromise(sql.closeFx);
	}
});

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
