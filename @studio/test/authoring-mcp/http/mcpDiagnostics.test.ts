import { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("records pre-callback admission and stale tool errors without authored inputs or credentials", async () => {
	const records: createMcpDiagnosticHandlerFx.Record[] = [];
	const { ownership, port } = await createMcpHarness(Effect.runPromise, undefined, (record) =>
		Effect.sync(() => {
			records.push(record);
		}),
	);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const result = await client.callTool({
		name: "graph_operations",
		arguments: {
			kinds: [],
		},
	});
	expect(result.isError).toBe(true);
	await expect
		.poll(() =>
			records.some(
				(record) =>
					record.message === "Studio MCP tool completed" &&
					record.level === "warning" &&
					record.body.includes('Tool: "graph_operations"'),
			),
		)
		.toBe(true);
	const start = records.find((record) => record.message === "Studio MCP tool started")!;
	const end = records.find((record) => record.message === "Studio MCP tool completed")!;
	expect(end.body.split("\n")[0]).toBe(start.body.split("\n")[0]);
	await expect(
		client.callTool({
			name: "graph_schema",
			arguments: {
				authorization: "PRIVATE_AUTH",
				input: "PRIVATE_CONFIG",
			},
		}),
	).rejects.toThrow();
	await expect
		.poll(() =>
			records.some(
				(record) =>
					record.message === "Studio MCP tool completed" &&
					record.level === "warning" &&
					record.body.includes('Tool: "graph_schema"'),
			),
		)
		.toBe(true);
	expect(JSON.stringify(records)).not.toContain("PRIVATE_AUTH");
	expect(JSON.stringify(records)).not.toContain("PRIVATE_CONFIG");
	const beforeSchema = records.length;
	const schema = await client.callTool({
		name: "graph_schema_json",
		arguments: {},
	});
	expect(schema.isError).not.toBe(true);
	await expect
		.poll(() =>
			records
				.slice(beforeSchema)
				.some((record) => record.message === "Studio MCP tool completed"),
		)
		.toBe(true);
	expect(JSON.stringify(records)).not.toContain('"querySchema":');
});

it("never changes MCP results when the diagnostics sink fails", async () => {
	const { ownership, port } = await createMcpHarness(Effect.runPromise, undefined, () =>
		Effect.fail(new Error("sink unavailable")),
	);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const response = await client.callTool({
		name: "graph_schema_json",
		arguments: {},
	});
	expect(response.isError).not.toBe(true);
});
