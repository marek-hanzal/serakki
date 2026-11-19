import { request as nodeRequest, type OutgoingHttpHeaders } from "node:http";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { McpInputLimits } from "~studio/authoring-mcp/constant/McpInputLimits";
import { cleanupMcpHarnesses, createMcpHarness } from "./support/createMcpHarness";

vi.mock("@modelcontextprotocol/server", async (importOriginal) => {
	const sdk = await importOriginal<typeof import("@modelcontextprotocol/server")>();
	return {
		...sdk,
		createMcpHandler: (...args: Parameters<typeof sdk.createMcpHandler>) => {
			const handler = sdk.createMcpHandler(...args);
			return {
				...handler,
				fetch: async (request, options) => {
					if (request.headers.has("x-test-transport-error"))
						throw new Error("Private transport failure");
					return handler.fetch(request, options);
				},
			} satisfies typeof handler;
		},
	};
});

afterEach(() => {
	vi.restoreAllMocks();
	return cleanupMcpHarnesses();
});

const headers = {
	"content-type": "application/json",
	accept: "application/json, text/event-stream",
	"mcp-protocol-version": "2025-03-26",
};

const sendRawRequestFn = (url: URL, headers: OutgoingHttpHeaders, body?: string) =>
	new Promise<{
		status: number | undefined;
		connection: string | undefined;
		body: string;
	}>((resolve, reject) => {
		const outgoing = nodeRequest(
			url,
			{
				method: "POST",
				headers,
				agent: false,
			},
			(response) => {
				let body = "";
				response.setEncoding("utf8");
				response.on("data", (chunk) => {
					body += chunk;
				});
				response.on("error", reject);
				response.on("end", () => {
					resolve({
						status: response.statusCode,
						connection: response.headers.connection,
						body,
					});
					outgoing.destroy();
				});
			},
		);
		outgoing.on("error", reject);
		if (body === undefined) outgoing.flushHeaders();
		else {
			outgoing.write(body.slice(0, 100));
			outgoing.end(body.slice(100));
		}
	});

it("admits exactly 1 MiB and rejects larger declared and chunked UTF-8 bodies before SDK admission", async () => {
	const { ownership, port } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const url = new URL(`http://127.0.0.1:${port}/api/mcp`);
	const request = {
		jsonrpc: "2.0",
		id: 1,
		method: "ping",
		params: {
			padding: "",
		},
	};
	const padding = " ".repeat(
		McpInputLimits.requestBodyBytes - Buffer.byteLength(JSON.stringify(request)),
	);
	const exact = JSON.stringify({
		...request,
		params: {
			padding,
		},
	});
	const accepted = await fetch(url, {
		method: "POST",
		headers,
		body: exact,
	});
	expect(accepted.status, await accepted.text()).toBe(200);
	const oversized = JSON.stringify({
		...request,
		params: {
			padding: `é${padding.slice(1)}`,
		},
	});
	// The declared length must reject before waiting for a body that has not arrived.
	const declared = await sendRawRequestFn(url, {
		...headers,
		"content-length": String(McpInputLimits.requestBodyBytes + 1),
	});
	expect(declared.status).toBe(413);
	const rejection = {
		jsonrpc: "2.0",
		error: {
			code: -32000,
			message: `Payload Too Large: Request body must not exceed ${McpInputLimits.requestBodyBytes} bytes`,
		},
		id: null,
	};
	expect(JSON.parse(declared.body)).toEqual(rejection);
	expect(declared.connection).toBe("close");
	const chunked = await sendRawRequestFn(url, headers, oversized);
	expect(chunked.status).toBe(413);
	expect(chunked.connection).toBe("close");
	expect(JSON.parse(chunked.body)).toEqual(rejection);
});

it("keeps SDK protocol errors and returns a private JSON-RPC 500 when the transport throws", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const { ownership, port } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const url = `http://127.0.0.1:${port}/api/mcp`;
	const malformed = await fetch(url, {
		method: "POST",
		headers,
		body: "{",
	});
	expect(malformed.status).toBe(400);
	expect(await malformed.json()).toMatchObject({
		jsonrpc: "2.0",
		error: {
			code: -32700,
		},
		id: null,
	});
	const failed = await fetch(url, {
		method: "POST",
		headers: {
			...headers,
			"x-test-transport-error": "1",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 2,
			method: "ping",
		}),
	});
	expect(failed.status).toBe(500);
	expect(await failed.json()).toEqual({
		jsonrpc: "2.0",
		error: {
			code: -32603,
			message: "Internal server error",
		},
		id: null,
	});
	expect(log).toHaveBeenCalledWith("Serakki Studio MCP request failed.", expect.any(Error));
});
