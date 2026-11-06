import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { createMcpDiagnosticHandlerFx } from "~/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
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
		.poll(() => records.some((record) => record.body.includes('[]: Unrecognized key: "kinds"')))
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
	).rejects.toThrow("Tool graph_schema not found");
	await expect
		.poll(() => records.some((record) => record.body.includes("Tool graph_schema not found")))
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

it("stops pending response observation on close without recording a false completion", async () => {
	const records: createMcpDiagnosticHandlerFx.Record[] = [];
	const handler = createMcpHandler(
		() =>
			new McpServer({
				name: "diagnostics-test",
				version: "1",
			}),
	);
	const observed = Effect.runSync(
		createMcpDiagnosticHandlerFx({
			handler: {
				...handler,
				fetch: async () =>
					new Response(new ReadableStream<Uint8Array>(), {
						headers: {
							"content-type": "text/event-stream",
						},
					}),
			},
			readProjectContextFn: () => undefined,
			runPromiseFn: Effect.runPromise,
			writeMcpLogFx: (record) =>
				Effect.sync(() => {
					records.push(record);
				}),
		}),
	);
	const response = await observed.fetch(
		new Request("http://localhost/api/mcp", {
			method: "POST",
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "tools/call",
				params: {
					name: "graph_operations",
					arguments: {},
				},
			}),
		}),
	);
	await observed.close();
	await response.body?.cancel();
	await expect
		.poll(() =>
			records.some((record) => record.message === "Studio MCP response observation failed"),
		)
		.toBe(true);
	expect(records.some((record) => record.message === "Studio MCP tool completed")).toBe(false);
});

it("caps diagnostic capture without truncating the response delivered to the client", async () => {
	const records: createMcpDiagnosticHandlerFx.Record[] = [];
	const handler = createMcpHandler(
		() =>
			new McpServer({
				name: "diagnostics-test",
				version: "1",
			}),
	);
	const payload = JSON.stringify({
		jsonrpc: "2.0",
		id: 1,
		result: {
			content: [
				{
					type: "text",
					text: "private".repeat(100000),
				},
			],
		},
	});
	const observed = Effect.runSync(
		createMcpDiagnosticHandlerFx({
			handler: {
				...handler,
				fetch: async () =>
					new Response(payload, {
						headers: {
							"content-type": "application/json",
						},
					}),
			},
			readProjectContextFn: () => undefined,
			runPromiseFn: Effect.runPromise,
			writeMcpLogFx: (record) =>
				Effect.sync(() => {
					records.push(record);
				}),
		}),
	);
	try {
		const response = await observed.fetch(
			new Request("http://localhost/api/mcp", {
				method: "POST",
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 1,
					method: "tools/call",
					params: {
						name: "graph_operations_json",
						arguments: {},
					},
				}),
			}),
		);
		expect(await response.text()).toBe(payload);
		await expect
			.poll(() =>
				records.some((record) => record.body.includes("response exceeds diagnostic limit")),
			)
			.toBe(true);
		expect(JSON.stringify(records)).not.toContain("private");
	} finally {
		await observed.close();
	}
});

it("bounds error capture while preserving the client response and omitting private payloads", async () => {
	const records: createMcpDiagnosticHandlerFx.Record[] = [];
	const handler = createMcpHandler(
		() =>
			new McpServer({
				name: "diagnostics-test",
				version: "1",
			}),
	);
	const payload = {
		jsonrpc: "2.0",
		id: 1,
		result: {
			isError: true,
			content: [
				{
					type: "text",
					text: "Renderer timeout " + "e".repeat(20000),
				},
				{
					type: "image",
					data: "PRIVATE_IMAGE",
					mimeType: "image/png",
				},
			],
		},
	};
	const observed = Effect.runSync(
		createMcpDiagnosticHandlerFx({
			handler: {
				...handler,
				fetch: async () =>
					new Response(JSON.stringify(payload), {
						headers: {
							"content-type": "application/json",
						},
					}),
			},
			readProjectContextFn: () => undefined,
			runPromiseFn: Effect.runPromise,
			writeMcpLogFx: (record) =>
				Effect.sync(() => {
					records.push(record);
				}),
		}),
	);
	try {
		const response = await observed.fetch(
			new Request("http://localhost/api/mcp", {
				method: "POST",
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 1,
					method: "tools/call",
					params: {
						name: "board_command",
						arguments: {
							commands: "PRIVATE_INPUT",
						},
					},
				}),
			}),
		);
		expect(await response.json()).toEqual(payload);
		await expect
			.poll(() => records.some((record) => record.message === "Studio MCP tool completed"))
			.toBe(true);
		const end = records.find((record) => record.message === "Studio MCP tool completed");
		expect(end?.body.length).toBeLessThan(17000);
		expect(JSON.stringify(records)).not.toContain("PRIVATE_IMAGE");
		expect(JSON.stringify(records)).not.toContain("PRIVATE_INPUT");
	} finally {
		await observed.close();
	}
});
