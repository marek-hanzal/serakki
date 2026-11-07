import { LineSchema } from "~/production-line/schema/LineSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphFlowEvidenceFn } from "~/graph/fn/readGraphFlowEvidenceFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { createProjectSqlFx } from "~/project-sql/fx/createProjectSqlFx";
import { configFn, lineFn, spawnFn } from "~test/production-line/fx/LineSelectionLock.test/fixture";

it("retains Lock unlock as an exact local reference without making it an output or an eligibility gate", async () => {
	const source = configFn();
	const owner = source.items.source;
	delete owner.interactions;
	delete owner.reactions;
	owner.interval = owner.interval?.filter(({ uid }) => uid !== "phase");
	const lines = [
		{
			...lineFn("a"),
			outcome: {
				type: "sequence",
				outcome: [
					{
						type: "lock",
						unlock: "permit",
					},
					{
						type: "item",
						subject: "item",
						itemUid: "output:a",
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "random",
					},
					{
						type: "lock",
					},
				],
			},
		},
		{
			...lineFn("b"),
			outcome: {
				type: "roll-set",
				sets: [
					{
						type: "sequence",
						weight: 3,
						available: "blocked",
						outcome: [
							{
								...spawnFn("output:b"),
								available: "permit",
							},
						],
					},
				],
			},
		},
	];
	owner.interval = [
		{
			uid: "interval",
			intervalMs: 100,
			lines: lines.map((line) => ({
				...LineSchema.parse(line),
				weight: 1,
			})),
		},
	];
	const config = prepareGameConfigFn(source);
	const facts = compileGraphFactsFn(config);
	const unlocks = facts.edges.filter(({ kind }) => kind === "lock-unlock-condition");
	expect(unlocks).toHaveLength(1);
	const unlock = unlocks[0];
	expect(unlock.to).toBe(
		readGraphLogicIdFn({
			kind: "condition",
			ownerItemUid: "source",
			uid: "permit",
		}),
	);
	expect(unlock.source).toEqual([
		"items",
		"source",
		"interval",
		0,
		"lines",
		0,
		"outcome",
		"outcome",
		0,
		"unlock",
	]);
	expect(unlock.annotations.setId).toBeUndefined();
	expect(unlock.annotations.rollId).toBeUndefined();
	const weighted = facts.edges.find(
		({ kind, to }) => kind === "line-item-outcome" && to === "item:output:b",
	);
	expect(weighted?.source).toEqual([
		"items",
		"source",
		"interval",
		0,
		"lines",
		1,
		"outcome",
		"sets",
		0,
		"outcome",
		0,
		"itemUid",
	]);
	expect(weighted?.annotations).toMatchObject({
		setIndex: 0,
		setWeight: 3,
		outcomeIndex: 0,
	});
	expect(weighted?.annotations.rollId).toBeUndefined();
	expect(weighted?.annotations.rollIndex).toBeUndefined();
	const gates = facts.edges.filter(({ kind }) => kind === "outcome-condition");
	expect(gates).toHaveLength(1);
	expect(gates.map(({ source }) => source)).toEqual([
		[
			"items",
			"source",
			"interval",
			0,
			"lines",
			1,
			"outcome",
			"sets",
			0,
			"outcome",
			0,
			"available",
		],
	]);
	const index = compileGraphOperationIndexFn(facts);
	expect(
		index.participants.filter(({ edgeId }) => edgeId === unlock.id).map(({ role }) => role),
	).toEqual([
		"reference",
	]);
	const output = facts.edges.find(({ kind }) => kind === "line-item-outcome")!;
	const operation = facts.operations.find(({ id }) => id === output.operationId)!;
	const evidence = readGraphFlowEvidenceFn(operation, output, "owner", [], index.nodes);
	expect(evidence.facts.join("\n")).not.toContain("permit");
	expect(evidence.facts.join("\n")).not.toContain("weighted selection");
	const setGate = facts.edges.find(
		({ kind, operationId }) =>
			kind === "outcome-set-condition" && operationId === weighted?.operationId,
	);
	expect(setGate?.source).toEqual([
		"items",
		"source",
		"interval",
		0,
		"lines",
		1,
		"outcome",
		"sets",
		0,
		"available",
	]);
	expect(setGate?.annotations.setIndex).toBe(0);
	const sql = await Effect.runPromise(createProjectSqlFx());
	try {
		await Effect.runPromise(
			sql.handleFx({
				kind: "publish",
				requestId: 1,
				source: {
					projectId: "lock",
					revision: 1,
					config,
				},
			}),
		);
		const rows = await Effect.runPromise(
			sql.handleFx({
				kind: "query",
				requestId: 2,
				format: "jsonl",
				params: [],
				query: "SELECT o.owner_item_uid,o.unlock_condition_uid,c.title,o.item_uid,o.quantity_min FROM outcomes o JOIN conditions c ON c.owner_id=o.owner_id AND c.uid=o.unlock_condition_uid WHERE o.type='lock'",
			}),
		);
		expect(JSON.parse(rows)).toEqual({
			owner_item_uid: "source",
			unlock_condition_uid: "permit",
			title: "permit",
			item_uid: null,
			quantity_min: null,
		});
		const hierarchy = await Effect.runPromise(
			sql.handleFx({
				kind: "query",
				requestId: 3,
				format: "jsonl",
				params: [],
				query: "SELECT (SELECT count(*) FROM outcome_sets) AS sets,(SELECT count(*) FROM outcome_rolls) AS rolls,(SELECT count(*) FROM outcomes WHERE outcome_form='sequence' AND set_index IS NULL AND roll_index IS NULL) AS direct_leaves,(SELECT count(*) FROM outcomes WHERE outcome_form='roll-set' AND set_index=0 AND roll_index IS NULL) AS weighted_leaves,(SELECT available_condition_uid FROM outcome_sets WHERE outcome_form='roll-set') AS set_gate",
			}),
		);
		expect(JSON.parse(hierarchy)).toEqual({
			sets: 1,
			rolls: 0,
			direct_leaves: 3,
			weighted_leaves: 1,
			set_gate: "blocked",
		});
		const conditions = await Effect.runPromise(
			sql.handleFx({
				kind: "query",
				requestId: 4,
				format: "jsonl",
				params: [],
				query: "SELECT item_uid,available_condition_uid FROM outcomes WHERE item_uid IS NOT NULL ORDER BY item_uid",
			}),
		);
		expect(conditions.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				item_uid: "output:a",
				available_condition_uid: null,
			},
			{
				item_uid: "output:b",
				available_condition_uid: "permit",
			},
		]);
	} finally {
		await Effect.runPromise(sql.closeFx);
	}
});
