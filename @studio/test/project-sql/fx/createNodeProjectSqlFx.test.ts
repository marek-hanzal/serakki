import { Effect } from "effect";
import { expect, it } from "vitest";
import { createNodeProjectSqlFx } from "~studio/project-sql/fx/createNodeProjectSqlFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { configFn, itemFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import type { ProjectSql } from "~studio/project-sql/type/ProjectSql";

it("retires a cancelled synchronous SQL worker and rebuilds the next exact publication including same-revision replacements", async () => {
	const owner = await Effect.runPromise(createNodeProjectSqlFx);
	const source: ProjectSql.Source = {
		projectId: "test",
		revision: 1,
		config: prepareGameConfigFn(
			configFn({
				101: itemFn(101, {
					title: "A",
				}),
			}),
		),
	};
	try {
		await Effect.runPromise(
			owner.executeFx(source, {
				kind: "schema",
			}),
		);
		const controller = new AbortController();
		const running = Effect.runPromise(
			owner.executeFx(source, {
				kind: "query",
				format: "jsonl",
				params: [],
				query: "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n) SELECT sum(x) FROM n",
			}),
			{
				signal: controller.signal,
			},
		);
		setTimeout(() => controller.abort(), 30);
		await expect(running).rejects.toThrow();
		const replacement = {
			...source,
			config: prepareGameConfigFn(
				configFn({
					102: itemFn(102, {
						title: "B",
					}),
				}),
			),
		};
		expect(
			await Effect.runPromise(
				owner.executeFx(replacement, {
					kind: "query",
					format: "jsonl",
					params: [],
					query: "SELECT uid FROM items",
				}),
			),
		).toBe('{"uid":102}');
		const sibling = {
			...source,
			revision: 2,
		};
		const [older, newer] = await Promise.all([
			Effect.runPromise(
				owner.executeFx(replacement, {
					kind: "query",
					format: "jsonl",
					params: [],
					query: "SELECT revision,uid FROM project CROSS JOIN items",
				}),
			),
			Effect.runPromise(
				owner.executeFx(sibling, {
					kind: "query",
					format: "jsonl",
					params: [],
					query: "SELECT revision,uid FROM project CROSS JOIN items",
				}),
			),
		]);
		expect(older).toBe('{"revision":1,"uid":102}');
		expect(newer).toBe('{"revision":2,"uid":101}');
	} finally {
		await Effect.runPromise(owner.closeFx);
	}
	await expect(
		Effect.runPromise(
			owner.executeFx(source, {
				kind: "schema",
			}),
		),
	).rejects.toThrow(/closed/);
});
