import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphFlowEvidenceFn } from "~/graph/fn/readGraphFlowEvidenceFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { createProjectSqlFx } from "~/project-sql/fx/createProjectSqlFx";
import {
	configFn,
	lineFn,
	lockFn,
	spawnFn,
} from "~test/production-line/fx/LineSelectionLock.test/fixture";

it("retains Lock unlock as an exact local reference without making it an output or an eligibility gate", async () => {
	const source = configFn();
	const owner = source.items.source;
	delete owner.interactions;
	delete owner.lifetime;
	delete owner.reactions;
	owner.lines = [
		lineFn("a", [
			lockFn(),
			spawnFn("output:a"),
		]),
	];
	owner.interval = {
		intervalMs: 100,
		lines: [
			{
				lineUid: "a",
				weight: 1,
			},
		],
	};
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
		"lines",
		0,
		"outcome",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"unlock",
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
	} finally {
		await Effect.runPromise(sql.closeFx);
	}
});
