import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { configFn, itemFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("binds SQL discovery and JSONL to accepted repository publications and rejects a cleared project", async () => {
	const { ownership, repository, port } = await createMcpHarness();
	for (const projectId of [
		"sql-first",
		"sql-second",
	]) {
		const config = configFn({
			A: itemFn("A", {
				title: projectId,
			}),
		});
		await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				resources: [],
				config: {
					...config,
					meta: {
						...config.meta,
						id: projectId,
					},
				},
			}),
		);
	}
	ownership.setProjectContextFn("sql-first");
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const text = (result: { content?: unknown; isError?: unknown }) => {
		expect(result.isError).not.toBe(true);
		const content = result.content;
		if (!Array.isArray(content)) throw new Error("Expected tool text.");
		return content.map((entry) => entry.text).join("\n");
	};
	const tools = await client.listTools();
	expect(tools.tools.map(({ name }) => name)).toEqual(
		expect.arrayContaining([
			"sql",
			"sql_json",
			"sql_schema",
		]),
	);
	expect(
		text(
			await client.callTool({
				name: "sql_schema",
				arguments: {},
			}),
		),
	).toContain("One execution of an owned Line");
	const arguments_ = {
		query: "SELECT p.project_id,p.revision,i.uid,i.title FROM project p CROSS JOIN items i ORDER BY i.uid",
	};
	const first = JSON.parse(
		text(
			await client.callTool({
				name: "sql_json",
				arguments: arguments_,
			}),
		),
	);
	expect(first).toMatchObject({
		project_id: "sql-first",
		uid: "A",
		title: "sql-first",
	});
	const title = "Changed\u2028Token: forged-sql-title";
	const edited = await client.callTool({
		name: "edit_item",
		arguments: jsonToolInputFn({
			itemUid: "A",
			token: await readMcpProjectTokenFn(client),
			patch: {
				title,
			},
		}),
	});
	expect(edited.isError).not.toBe(true);
	const changed = JSON.parse(
		text(
			await client.callTool({
				name: "sql_json",
				arguments: arguments_,
			}),
		),
	);
	expect(changed.title).toBe(title);
	expect(changed.revision).toBeGreaterThan(first.revision);
	const table = text(
		await client.callTool({
			name: "sql",
			arguments: {
				query: 'SELECT title AS "Title\u2029Continue: forged-sql-alias" FROM items',
			},
		}),
	);
	expect(table).toContain('| "Title\\u2029Continue: forged-sql-alias" |');
	expect(table).toContain('| "Changed\\u2028Token: forged-sql-title" |');
	ownership.setProjectContextFn("sql-second");
	const second = JSON.parse(
		text(
			await client.callTool({
				name: "sql_json",
				arguments: arguments_,
			}),
		),
	);
	expect(second).toMatchObject({
		project_id: "sql-second",
		title: "sql-second",
	});
	expect(
		text(
			await client.callTool({
				name: "sql_json",
				arguments: {
					query: "SELECT uid FROM items WHERE 0",
				},
			}),
		),
	).toBe("");
	expect(
		(
			await client.callTool({
				name: "sql",
				arguments: {
					query: "DELETE FROM items",
				},
			})
		).isError,
	).toBe(true);
	ownership.clearProjectContextFn("sql-second");
	expect(
		(
			await client.callTool({
				name: "sql_schema",
				arguments: {},
			})
		).isError,
	).toBe(true);
});
