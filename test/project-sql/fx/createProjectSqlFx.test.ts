import { requireReactionLinesFn } from "~test/reaction/support/requireReactionLinesFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectSqlFx } from "~/project-sql/fx/createProjectSqlFx";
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
		counterUid: "energy",
		min: 1,
		minInclusive: false,
		maxInclusive: true,
		not: false,
	} as const;
	const config = prepareGameConfigFn(
		configFn({
			A: itemFn("A", {
				interactions: [
					{
						uid: "direct",
						on: "apply",
						selector: {
							type: "item",
							itemUid: "B",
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
							available: "counterparty-charge",
							outcome: [
								{
									type: "counter",
									target: {
										type: "self",
									},
									counterUid: "energy",
									delta: 1,
								},
							],
						},
					},
				],
				reactions: [
					{
						uid: "edge",
						title: "Warm up",
						conditionUid: "condition:daytime",
						lines: [
							{
								...lineFn("shared", {
									input: [
										{
											type: "counter",
											target: {
												type: "self",
											},
											counterUid: "energy",
											cost: 0.1,
										},
										{
											type: "counter",
											target: {
												type: "query",
												itemUid: "B",
												distance: "close",
											},
											counterUid: "energy",
											cost: 0.25,
										},
									],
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
																type: "item",
																subject: "item",
																itemUid: "B",
																quantity: {
																	min: 1,
																	max: 1,
																},
																target: {
																	type: "position",
																	spaceUid: "T",
																	x: 2,
																	y: 0,
																},
															},
															{
																type: "counter",
																target: {
																	type: "query",
																	itemUid: "B",
																	distance: "close",
																},
																counterUid: "energy",
																delta: -0.25,
															},
														],
													},
												],
											},
										],
									},
								}),
								available: "condition:daytime",
								weight: 3,
							},
							{
								...lineFn("unused", {
									outcome: outputFn("B"),
								}),
								available: "condition:daytime",
								weight: 5,
							},
						],
					},
				],
				counters: [
					{
						uid: "energy",
						title: "Energy A",
						initial: 2,
						min: {
							base: 0,
							influences: [
								{
									uid: "wind",
									title: "Wind minimum",
									conditionUid: "condition:daytime",
									modifier: {
										type: "adjustment",
										adjust: 1,
									},
								},
							],
						},
						max: {
							base: 10,
							influences: [
								{
									uid: "wind",
									title: "Wind",
									conditionUid: "condition:daytime",
									modifier: {
										type: "adjustment",
										adjust: 1,
									},
								},
							],
						},
					},
				],
				conditions: [
					...timeConditions.conditions,
					{
						uid: "counterparty-charge",
						title: "Counterparty charge",
						root: counterRule,
					},
					{
						uid: "detached-charge",
						title: "Detached charge",
						root: counterRule,
					},
				],

				production: {
					defaultLineUid: "energy",
					lines: [
						{
							...lineFn("shared:production:energy", {
								input: [
									{
										type: "counter",
										target: {
											type: "self",
										},
										counterUid: "energy",
										cost: 0.1,
									},
									{
										type: "counter",
										target: {
											type: "query",
											itemUid: "B",
											distance: "close",
										},
										counterUid: "energy",
										cost: 0.25,
									},
								],
								outcome: outputFn("B"),
							}),
							uid: "energy",
							available: "condition:daytime",
							runtimeMs: {
								base: 100,
								influences: [
									{
										uid: "wind",
										title: "Wind duration",
										conditionUid: "condition:daytime",
										modifier: {
											type: "multiplier",
											multiplier: 0.5,
										},
									},
								],
							},
						},
						{
							...lineFn("shared:production:second", {
								input: [
									{
										type: "counter",
										target: {
											type: "self",
										},
										counterUid: "energy",
										cost: 0.1,
									},
									{
										type: "counter",
										target: {
											type: "query",
											itemUid: "B",
											distance: "close",
										},
										counterUid: "energy",
										cost: 0.25,
									},
								],
								outcome: outputFn("B"),
							}),
							uid: "second",
							available: "condition:daytime",
							runtimeMs: {
								base: 200,
							},
						},
					],
				},
			}),
			B: itemFn("B", {
				reactions: [
					{
						uid: "edge",
						title: "Cool down",
						conditionUid: "condition:daytime",
						lines: [
							{
								...lineFn("b-reaction", {}),
								available: "condition:daytime",
								weight: 1,
							},
						],
					},
				],
				counters: [
					{
						uid: "energy",
						title: "Energy B",
						initial: -1,
						max: {
							base: 5,
						},
					},
				],
				conditions: timeConditions.conditions.map((condition) => ({
					...condition,
					root:
						condition.root.type === "group"
							? ((set: typeof condition.root) =>
									set.uid === "ruleset:daytime"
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
		const schema = await Effect.runPromise(
			owner.handleFx({
				requestId: 2,
				kind: "schema",
			}),
		);
		expect(schema).toContain("line_uses");
		expect(schema).toContain("Columns: operation_id");
		expect(schema).toContain(
			"  Columns: item_uid, owner_space_uid, owner_id, line_index, production_uid, source_json, uid, title, outcome_form, json\n\n",
		);
		const rows = await Effect.runPromise(
			owner.handleFx({
				requestId: 3,
				kind: "query",
				format: "jsonl",
				params: [
					"A",
				],
				query: `SELECT i.uid,(SELECT count(*) FROM lines WHERE item_uid=i.uid) AS definitions,
			(SELECT count(*) FROM line_uses u JOIN lines l ON l.uid=u.line_uid WHERE l.item_uid=i.uid) AS uses,
			(SELECT count(*) FROM outcomes) AS leaves,
			(SELECT sum(quantity_min) FROM outcomes) AS minimum,
			(SELECT drop_target_space_uid || ':' || drop_target_x || ',' || drop_target_y FROM outcomes WHERE drop_target_type='position') AS drop_position,
			(SELECT counter_delta FROM outcomes WHERE counter_owner_item_uid='B' AND counter_distance='close') AS delta,
			(SELECT count(*) FROM conditions) AS conditions,
			(SELECT count(DISTINCT uid) FROM conditions) AS condition_uids,
			(SELECT count(*) FROM line_uses u JOIN conditions c ON c.owner_id=u.owner_id AND c.uid=u.available_condition_uid) AS qualified_gates,
			(SELECT line_uid FROM line_uses WHERE owner_item_uid=i.uid AND is_default=1) AS authored_default,
			(SELECT count(*) FROM graph_edges) AS edges FROM items i WHERE i.uid=?`,
			}),
		);
		expect(JSON.parse(rows)).toMatchObject({
			uid: "A",
			definitions: 4,
			uses: 4,
			leaves: 7,
			minimum: 4,
			drop_position: "T:2,0",
			delta: -0.25,
			conditions: 6,
			condition_uids: 4,
			qualified_gates: 5,
			authored_default: "energy",
		});
		expect(JSON.parse(rows).edges).toBeGreaterThan(3);
		const direct = await Effect.runPromise(
			owner.handleFx({
				requestId: 9,
				kind: "query",
				format: "jsonl",
				params: [],
				query: `SELECT g.source_json, json_extract(g.json,'$.selfItemUids[0]') AS self, g.line_uid, o.set_index, o.roll_index, o.outcome_index, o.type
					FROM graph_operations g JOIN outcomes o ON g.id=o.operation_id
					WHERE g.kind='interaction-branch' ORDER BY g.source_json`,
			}),
		);
		expect(direct.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				source_json: '["items","A","interactions",0,"dragged"]',
				self: "A",
				line_uid: null,
				set_index: null,
				roll_index: null,
				outcome_index: 0,
				type: "time",
			},
			{
				source_json: '["items","A","interactions",0,"receiver"]',
				self: "B",
				line_uid: null,
				set_index: null,
				roll_index: null,
				outcome_index: 0,
				type: "counter",
			},
		]);
		const raw = await Effect.runPromise(
			owner.handleFx({
				requestId: 4,
				kind: "query",
				format: "jsonl",
				query: "SELECT * FROM lines WHERE uid IN (?,?) ORDER BY uid",
				params: [
					"energy",
					"shared",
				],
			}),
		);
		expect(raw.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				item_uid: "A",
				owner_space_uid: null,
				owner_id: "item:A",
				line_index: 0,
				production_uid: "energy",
				source_json: '["items","A","production","lines",0]',
				uid: "energy",
				title: "shared:production:energy",
				outcome_form: "roll-set",
				json: JSON.stringify(config.itemById.get("A")?.production?.lines[0]),
			},
			{
				item_uid: "A",
				owner_space_uid: null,
				owner_id: "item:A",
				line_index: 0,
				production_uid: null,
				source_json: '["items","A","reactions",0,"lines",0]',
				uid: "shared",
				title: "shared",
				outcome_form: "roll-set",
				json: JSON.stringify(
					requireReactionLinesFn(config.itemById.get("A")?.reactions?.[0])[0],
				),
			},
		]);
		const scoped = await Effect.runPromise(
			owner.handleFx({
				requestId: 5,
				kind: "query",
				format: "jsonl",
				params: [],
				query: "SELECT owner_item_uid,json_extract(json,'$.children[0].not') AS negated,source_json FROM rule_sets WHERE uid='ruleset:daytime' ORDER BY owner_item_uid",
			}),
		);
		expect(scoped.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				owner_item_uid: "A",
				negated: 0,
				source_json: JSON.stringify([
					"items",
					"A",
					"conditions",
					0,
					"root",
				]),
			},
			{
				owner_item_uid: "B",
				negated: 1,
				source_json: JSON.stringify([
					"items",
					"B",
					"conditions",
					0,
					"root",
				]),
			},
		]);
		const costs = await Effect.runPromise(
			owner.handleFx({
				requestId: 7,
				kind: "query",
				format: "jsonl",
				params: [],
				query: `SELECT i.input_index,i.owner_item_uid,i.type,i.item_uid,i.quantity,coalesce(i.counter_owner_item_uid,l.item_uid) AS counter_owner_item_uid,c.title,i.counter_cost,i.counter_target_type,i.counter_distance
				FROM line_inputs i JOIN lines l ON l.uid=i.line_uid JOIN counters c ON c.owner_item_uid=coalesce(i.counter_owner_item_uid,l.item_uid) AND c.uid=i.counter_uid WHERE i.line_uid='shared' ORDER BY i.input_index`,
			}),
		);
		expect(costs.split("\n").map((line) => JSON.parse(line))).toEqual([
			{
				input_index: 0,
				owner_item_uid: "A",
				type: "counter",
				item_uid: null,
				quantity: null,
				counter_owner_item_uid: "A",
				title: "Energy A",
				counter_cost: 0.1,
				counter_target_type: "self",
				counter_distance: null,
			},
			{
				input_index: 1,
				owner_item_uid: "A",
				type: "counter",
				item_uid: null,
				quantity: null,
				counter_owner_item_uid: "B",
				title: "Energy B",
				counter_cost: 0.25,
				counter_target_type: "query",
				counter_distance: "close",
			},
		]);
		const counter = await Effect.runPromise(
			owner.handleFx({
				requestId: 6,
				kind: "query",
				format: "jsonl",
				params: [],
				query: `SELECT r.owner_item_uid,c.owner_item_uid AS counter_owner_item_uid,c.title,c.initial_value,c.minimum,c.maximum,r.minimum_inclusive,
			(SELECT count(*) FROM counters ci JOIN influences i ON i.consumer_type='counter' AND i.owner_item_uid=ci.owner_item_uid AND i.consumer_uid=ci.uid) AS bound_influences,
			(SELECT count(*) FROM influences WHERE owner_item_uid='A' AND consumer_uid='energy' AND uid='wind') AS inline_occurrences,
			(SELECT source_json FROM influences WHERE owner_item_uid='A' AND consumer_type='counter' AND consumer_uid='energy' AND uid='wind' AND value_field='min') AS minimum_source,
			(SELECT source_json FROM influences WHERE owner_item_uid='A' AND consumer_type='counter' AND consumer_uid='energy' AND uid='wind' AND value_field='max') AS maximum_source,
			(SELECT source_json FROM influences WHERE owner_item_uid='A' AND consumer_type='production' AND consumer_uid='energy' AND uid='wind' AND value_field='runtimeMs') AS duration_source,
			(SELECT count(*) FROM counter_rules d LEFT JOIN graph_edges de
			 ON de.kind='rule-counter' AND de.source_json=json_insert(d.source_json,'$[#]','counterUid')
			 WHERE d.condition_uid='detached-charge' AND de.id IS NULL) AS detached_rules
			FROM counter_rules r JOIN graph_edges e
			 ON e.kind='rule-counter' AND e.source_json=json_insert(r.source_json,'$[#]','counterUid')
			JOIN graph_nodes n ON n.id=e.to_id
			JOIN counters c ON c.owner_item_uid=json_extract(n.json,'$.ownerItemUid') AND c.uid=r.counter_uid`,
			}),
		);
		expect(JSON.parse(counter)).toEqual({
			owner_item_uid: "A",
			counter_owner_item_uid: "B",
			title: "Energy B",
			initial_value: -1,
			minimum: null,
			maximum: 5,
			minimum_inclusive: 0,
			bound_influences: 2,
			inline_occurrences: 3,
			detached_rules: 1,
			minimum_source: JSON.stringify([
				"items",
				"A",
				"counters",
				0,
				"min",
				"influences",
				0,
			]),
			maximum_source: JSON.stringify([
				"items",
				"A",
				"counters",
				0,
				"max",
				"influences",
				0,
			]),
			duration_source: JSON.stringify([
				"items",
				"A",
				"production",
				"lines",
				0,
				"runtimeMs",
				"influences",
				0,
			]),
		});
		const reactions = await Effect.runPromise(
			owner.handleFx({
				requestId: 8,
				kind: "query",
				format: "jsonl",
				params: [],
				query: `SELECT r.owner_item_uid,r.uid,r.title,c.title AS condition_title,l.uid AS line_uid,u.source_uid,u.runtime_ms,u.weight,u.is_default,rl.weight AS pool_weight,rl.source_json
			FROM reactions r JOIN conditions c ON c.owner_item_uid=r.owner_item_uid AND c.uid=r.condition_uid
			JOIN reaction_lines rl ON rl.owner_item_uid=r.owner_item_uid AND rl.reaction_uid=r.uid
			JOIN lines l ON l.item_uid=rl.owner_item_uid AND l.uid=rl.line_uid
			JOIN line_uses u ON u.use_type='reaction' AND u.owner_item_uid=r.owner_item_uid AND u.source_uid=r.uid AND u.line_uid=rl.line_uid ORDER BY r.owner_item_uid,rl.line_index`,
			}),
		);
		expect(reactions.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				owner_item_uid: "A",
				uid: "edge",
				title: "Warm up",
				condition_title: "Daytime",
				line_uid: "shared",
				source_uid: "edge",
				runtime_ms: null,
				weight: 3,
				pool_weight: 3,
				source_json: JSON.stringify([
					"items",
					"A",
					"reactions",
					0,
					"lines",
					0,
				]),
				is_default: null,
			},
			{
				owner_item_uid: "A",
				uid: "edge",
				title: "Warm up",
				condition_title: "Daytime",
				line_uid: "unused",
				source_uid: "edge",
				runtime_ms: null,
				weight: 5,
				pool_weight: 5,
				is_default: null,
				source_json: JSON.stringify([
					"items",
					"A",
					"reactions",
					0,
					"lines",
					1,
				]),
			},
			{
				owner_item_uid: "B",
				uid: "edge",
				title: "Cool down",
				condition_title: "Daytime",
				line_uid: "b-reaction",
				source_uid: "edge",
				runtime_ms: null,
				weight: 1,
				pool_weight: 1,
				source_json: JSON.stringify([
					"items",
					"B",
					"reactions",
					0,
					"lines",
					0,
				]),
				is_default: null,
			},
		]);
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
							A: itemFn("A"),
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
}, 10_000);
