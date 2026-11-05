import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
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
				use_type: "lifetime",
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
