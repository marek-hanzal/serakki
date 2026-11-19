import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectSqlFx } from "~studio/project-sql/fx/createProjectSqlFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
} from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { timeConditions } from "~test/condition/support/timeConditions";
it("preserves shared Line use and leaf Outcome multiplicity without counting relationship edges as outputs", async () => {
	const counterRule = {
		type: "counter",
		counterUid: 7401,
		min: 1,
		minInclusive: false,
		maxInclusive: true,
		not: false,
	} as const;
	const config = prepareGameConfigFn(
		configFn({
			101: itemFn(101, {
				title: "A",
				interactions: [
					{
						uid: 7421,
						on: "apply",
						selector: {
							type: "item",
							itemUid: 102,
						},
						dragged: {
							type: "sequence",
							outcome: [
								{
									type: "time",
									time: 360,
								},
							],
						},
						receiver: {
							type: "sequence",
							available: 7411,
							outcome: [
								{
									type: "counter",
									counterUid: 7401,
									delta: 1,
								},
							],
						},
					},
				],
				interval: [
					{
						uid: 7422,
						intervalMs: 100,
						type: "roll-set",
						sets: [
							{
								type: "roll",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "item",
												subject: "item",
												itemUid: 102,
												quantity: {
													min: 1,
													max: 1,
												},
												target: {
													type: "position",
													spaceUid: 201,
													x: 2,
													y: 0,
												},
											},
											{
												type: "counter",
												counterUid: 7401,
												delta: -0.25,
											},
										],
									},
								],
								weight: 3,
								available: 4101,
							},
							{
								...outputFn(102).sets[0],
								weight: 5,
								available: 4101,
							},
						],
					},
				],
				counters: [
					{
						uid: 7401,
						initial: 2,
						min: 0,
						max: 10,
					},
				],
				conditions: [
					...timeConditions({
						daytime: 4101,
						daytimeRuleSet: 4102,
						nighttime: 4103,
						nighttimeRuleSet: 4104,
					}).conditions,
					{
						uid: 7411,
						title: "Counterparty charge",
						root: counterRule,
					},
					{
						uid: 7412,
						title: "Detached charge",
						root: {
							type: "has-counter",
							counterUid: 7401,
							not: false,
						},
					},
				],
				production: {
					lines: [
						{
							...lineFn(7501, {
								title: "shared:production:energy",
								description: "shared:production:energy",
								outcome: outputFn(102),
							}),
							uid: 7501,
							available: 4101,
							runWhile: 4103,
							runtimeMs: 100,
						},
						{
							...lineFn(7502, {
								title: "shared:production:second",
								description: "shared:production:second",
								outcome: outputFn(102),
							}),
							uid: 7502,
							available: 4101,
							runtimeMs: 200,
						},
					],
				},
			}),
			102: itemFn(102, {
				title: "B",
				counters: [
					{
						uid: 7401,
						initial: -1,
						max: 5,
					},
				],
				conditions: timeConditions({
					daytime: 4201,
					daytimeRuleSet: 4202,
					nighttime: 4203,
					nighttimeRuleSet: 4204,
				}).conditions.map((condition) => ({
					...condition,
					root:
						condition.root.type === "group"
							? ((set: typeof condition.root) =>
									set.uid === 4202
										? {
												...set,
												children: [
													{
														type: "time",
														min: 600,
														max: 900,
														not: true,
													},
												],
											}
										: set)(condition.root)
							: condition.root,
				})),
			}),
		}),
	);
	config.counters = [
		{
			uid: 7401,
			title: "Energy A",
		},
	];
	const owner = await Effect.runPromise(createProjectSqlFx());
	try {
		await Effect.runPromise(
			owner.handleFx({
				requestId: 1,
				kind: "publish",
				source: {
					projectId: "test",
					revision: 1,
					config,
				},
			}),
		);
		const rows = await Effect.runPromise(
			owner.handleFx({
				requestId: 3,
				kind: "query",
				format: "jsonl",
				params: [
					101,
				],
				query: `SELECT i.uid,(SELECT count(*) FROM lines WHERE item_uid=i.uid) AS definitions,
			(SELECT count(*) FROM line_uses u JOIN lines l ON l.uid=u.line_uid WHERE l.item_uid=i.uid) AS uses,
			(SELECT count(*) FROM outcomes) AS leaves,
			(SELECT sum(quantity_min) FROM outcomes) AS minimum,
			(SELECT drop_target_space_uid || ':' || drop_target_x || ',' || drop_target_y FROM outcomes WHERE drop_target_type='position') AS drop_position,
			(SELECT counter_delta FROM outcomes WHERE type='counter' AND counter_delta < 0) AS delta,
			(SELECT count(*) FROM conditions) AS conditions,
			(SELECT count(DISTINCT uid) FROM conditions) AS condition_uids,
			(SELECT count(*) FROM line_uses u JOIN conditions c ON c.owner_id=u.owner_id AND c.uid=u.available_condition_uid) AS qualified_gates,
			(SELECT count(*) FROM line_uses u JOIN conditions c ON c.owner_id=u.owner_id AND c.uid=u.run_while_condition_uid) AS qualified_run_gates,
			(SELECT run_while_condition_uid FROM line_uses WHERE owner_item_uid=i.uid AND line_uid=7501) AS run_gate,
			(SELECT count(*) FROM graph_edges) AS edges FROM items i WHERE i.uid=?`,
			}),
		);
		expect(JSON.parse(rows)).toMatchObject({
			uid: 101,
			definitions: 2,
			uses: 2,
			leaves: 7,
			minimum: 4,
			drop_position: "201:2,0",
			delta: -0.25,
			conditions: 6,
			condition_uids: 6,
			qualified_gates: 2,
			qualified_run_gates: 1,
			run_gate: 4103,
		});
		expect(JSON.parse(rows).edges).toBeGreaterThan(3);
		const direct = await Effect.runPromise(
			owner.handleFx({
				requestId: 9,
				kind: "query",
				format: "jsonl",
				params: [],
				query: `SELECT g.source_json, json_extract(g.json,'$.selfItemUids[0]') AS self, g.line_uid, o.set_index, o.roll_index, o.outcome_index, o.type,
					(SELECT e.to_id FROM graph_edges e WHERE e.operation_id=g.id AND e.kind='counter-outcome') AS counter_node
					FROM graph_operations g JOIN outcomes o ON g.id=o.operation_id
					WHERE g.kind='interaction-branch' ORDER BY g.source_json`,
			}),
		);
		expect(direct.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				source_json: '["items",101,"interactions",0,"dragged"]',
				self: 101,
				line_uid: null,
				set_index: null,
				roll_index: null,
				outcome_index: 0,
				type: "time",
				counter_node: null,
			},
			{
				source_json: '["items",101,"interactions",0,"receiver"]',
				self: 102,
				line_uid: null,
				set_index: null,
				roll_index: null,
				outcome_index: 0,
				type: "counter",
				counter_node: "counter:7401",
			},
		]);
		const raw = await Effect.runPromise(
			owner.handleFx({
				requestId: 4,
				kind: "query",
				format: "jsonl",
				query: "SELECT * FROM lines WHERE uid IN (?,?) ORDER BY uid",
				params: [
					7501,
					7599,
				],
			}),
		);
		expect(raw.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				item_uid: 101,
				owner_id: "item:101",
				line_index: 0,
				production_uid: 7501,
				source_json: '["items",101,"production","lines",0]',
				uid: 7501,
				title: "shared:production:energy",
				outcome_form: "roll-set",
				json: JSON.stringify(config.itemById.get(101)?.production?.lines[0]),
			},
		]);
		const scoped = await Effect.runPromise(
			owner.handleFx({
				requestId: 5,
				kind: "query",
				format: "jsonl",
				params: [],
				query: "SELECT owner_item_uid,json_extract(json,'$.children[0].not') AS negated,source_json FROM rule_sets WHERE uid IN (4102,4202) ORDER BY owner_item_uid",
			}),
		);
		expect(scoped.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				owner_item_uid: 101,
				negated: 0,
				source_json: JSON.stringify([
					"items",
					101,
					"conditions",
					0,
					"root",
				]),
			},
			{
				owner_item_uid: 102,
				negated: 1,
				source_json: JSON.stringify([
					"items",
					102,
					"conditions",
					0,
					"root",
				]),
			},
		]);
		const counter = await Effect.runPromise(
			owner.handleFx({
				requestId: 6,
				kind: "query",
				format: "jsonl",
				params: [],
				query: `SELECT r.owner_item_uid,c.uid AS counter_uid,c.title,b.initial_value,b.minimum,b.maximum,r.minimum_inclusive,
			(SELECT minimum FROM initial_counters WHERE owner_item_uid=101 AND counter_uid=7401) AS owner_minimum,
			(SELECT maximum FROM initial_counters WHERE owner_item_uid=101 AND counter_uid=7401) AS owner_maximum,
			(SELECT count(*) FROM counter_rules d JOIN graph_edges de
			 ON de.kind='rule-counter' AND de.source_json=json_insert(d.source_json,'$[#]','counterUid')
			 WHERE d.condition_uid=7412 AND d.type='has-counter') AS detached_rules
			FROM counter_rules r JOIN counters c ON c.uid=r.counter_uid
			JOIN initial_counters b ON b.counter_uid=c.uid AND b.owner_item_uid=102
			WHERE r.condition_uid=7411 AND r.type='counter' `,
			}),
		);
		expect(JSON.parse(counter)).toEqual({
			owner_item_uid: 101,
			counter_uid: 7401,
			title: "Energy A",
			initial_value: -1,
			minimum: null,
			maximum: 5,
			minimum_inclusive: 0,
			owner_minimum: 0,
			owner_maximum: 10,
			detached_rules: 1,
		});
	} finally {
		await Effect.runPromise(owner.closeFx);
	}
});
it("keeps arbitrary agent SQL read-only, bounded and lossless across rejection and timeout", async () => {
	const owner = await Effect.runPromise(createProjectSqlFx());
	let sequence = 0;
	const query = (sql: string, params: Array<string | number | boolean | null> = []) =>
		Effect.runPromise(
			owner.handleFx({
				requestId: ++sequence,
				kind: "query",
				format: "jsonl",
				query: sql,
				params,
			}),
		);
	try {
		await Effect.runPromise(
			owner.handleFx({
				requestId: ++sequence,
				kind: "publish",
				source: {
					projectId: "test",
					revision: 1,
					config: prepareGameConfigFn(
						configFn({
							101: itemFn(101, {
								title: "A",
							}),
						}),
					),
				},
			}),
		);
		expect(
			await query("SELECT ? AS literal,? AS nullable,? AS boolean; -- ; ignored\n", [
				"x'; DROP TABLE items; --\n",
				null,
				true,
			]),
		).toBe('{"literal":"x\'; DROP TABLE items; --\\n","nullable":null,"boolean":1}');
		expect(await query("SELECT uid FROM items WHERE 0")).toBe("");
		expect(
			await query(
				"SELECT 9223372036854775807 AS big,x'00ff' AS bytes,x'' AS empty_bytes,NULL AS absent",
			),
		).toBe('{"big":"9223372036854775807","bytes":"00ff","empty_bytes":"","absent":null}');
		for (const sql of [
			"DELETE FROM items RETURNING uid",
			"PRAGMA query_only=OFF",
			"ATTACH ':memory:' AS other",
			"CREATE TABLE surprise(x)",
			"BEGIN",
			"SELECT 1; SELECT 2",
			"SELECT load_extension('x')",
			"WITH x AS (SELECT 1) DELETE FROM items RETURNING uid",
			"SELECT 1 AS x,2 AS x",
			"SELECT randomblob(1000000000)",
			"SELECT zeroblob(4194304) AS bytes",
			"SELECT printf('%300000s','x') AS too_large",
			"WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<1001) SELECT x FROM n",
			"SELECT ? AS missing",
			"SELECT 1\0; DELETE FROM items",
		])
			await expect(query(sql)).rejects.toThrow();
		await expect(
			query(
				"WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n) SELECT sum(x) FROM n",
			),
		).rejects.toThrow(/5 second/);
		expect(await query("SELECT COUNT(*) AS remaining FROM items")).toBe('{"remaining":1}');
	} finally {
		await Effect.runPromise(owner.closeFx);
	}
}, 10000);
