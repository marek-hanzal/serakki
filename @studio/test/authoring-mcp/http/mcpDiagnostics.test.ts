import { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";
import { toolTextFn } from "./support/toolText";

afterEach(cleanupMcpHarnesses);

it("records pre-callback admission and stale tool errors without authored inputs or credentials", async () => {
	const records: createMcpDiagnosticHandlerFx.Record[] = [];
	const { port } = await createMcpHarness(Effect.runPromise, undefined, (record) =>
		Effect.sync(() => {
			records.push(record);
		}),
	);
	const client = await connectMcpClient(port);
	const result = await client.callTool({
		name: "knowledge",
		arguments: {
			topic: "missing-topic",
		},
	});
	expect(result.isError).toBe(true);
	await expect
		.poll(() =>
			records.some(
				(record) =>
					record.message === "Studio MCP tool completed" &&
					record.level === "warning" &&
					record.body.includes('Tool: "knowledge"'),
			),
		)
		.toBe(true);
	const start = records.find((record) => record.message === "Studio MCP tool started")!;
	const end = records.find((record) => record.message === "Studio MCP tool completed")!;
	expect(end.body.split("\n")[0]).toBe(start.body.split("\n")[0]);
	await expect(
		client.callTool({
			name: "missing_tool",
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
					record.body.includes('Tool: "missing_tool"'),
			),
		)
		.toBe(true);
	expect(JSON.stringify(records)).not.toContain("PRIVATE_AUTH");
	expect(JSON.stringify(records)).not.toContain("PRIVATE_CONFIG");
	const beforeTopic = records.length;
	const topic = await client.callTool({
		name: "knowledge",
		arguments: {
			topic: "board",
		},
	});
	const resultLine = toolTextFn(topic)
		.split("\n")
		.find((line) => line.length > 40);
	if (resultLine === undefined) throw new Error("Missing successful tool text.");
	await expect
		.poll(() =>
			records
				.slice(beforeTopic)
				.some((record) => record.message === "Studio MCP tool completed"),
		)
		.toBe(true);
	expect(records.some((record) => record.body.includes(resultLine))).toBe(false);
});

it("never changes MCP results when the diagnostics sink fails", async () => {
	const { port } = await createMcpHarness(Effect.runPromise, undefined, () =>
		Effect.fail(new Error("sink unavailable")),
	);
	const client = await connectMcpClient(port);
	const response = await client.callTool({
		name: "knowledge",
		arguments: {
			topic: "overview",
		},
	});
	expect(response.isError).not.toBe(true);
});
