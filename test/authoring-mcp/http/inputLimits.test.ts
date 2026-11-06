import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { Effect } from "effect";
import { McpServer } from "@modelcontextprotocol/server";
import { afterEach, expect, it, vi } from "vitest";
import { McpInputLimits } from "~/authoring-mcp/constant/McpInputLimits";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);
afterEach(() => vi.restoreAllMocks());

it("rejects chunked POST bytes at the Node adapter before creating a request server", async () => {
	const { ownership, port, server } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const declaredLengths: Array<string | undefined> = [];
	server.on("request", (request) => declaredLengths.push(request.headers["content-length"]));
	const registerFn = vi.spyOn(McpServer.prototype, "registerTool");
	const chunk = new Uint8Array(64 * 1024).fill(32);
	let bytes = 0;
	const options = {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		},
		body: new ReadableStream<Uint8Array>({
			pull(controller) {
				if (bytes > McpInputLimits.requestBodyBytes) return controller.close();
				bytes += chunk.byteLength;
				controller.enqueue(chunk);
			},
		}),
		duplex: "half",
	};
	const response = await fetch(`http://127.0.0.1:${port}/api/mcp`, options);
	expect(response.status).toBe(413);
	expect(await response.text()).toContain(String(McpInputLimits.requestBodyBytes));
	expect(declaredLengths).toEqual([
		undefined,
	]);
	expect(registerFn).not.toHaveBeenCalled();
});

it("accepts an escaped 20-Item batch larger than the structured argument budget", async () => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const item = studioTestPayload.config.items.water;
	if (item === undefined) throw new Error("Missing synthetic Item.");
	const items = Array.from(
		{
			length: 20,
		},
		(_, index) => ({
			...item,
			uid: `item:${index}`,
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...studioTestPayload.config,
				items: {
					...studioTestPayload.config.items,
					...Object.fromEntries(
						items.map((item) => [
							item.uid,
							item,
						]),
					),
				},
			},
			resources: studioTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const linesPerItem = 150;
	const input = {
		token: await readMcpProjectTokenFn(client),
		items: items.map((item) => ({
			itemUid: item.uid,
			patch: {
				interval: {
					intervalMs: 100,
					lines: Array.from(
						{
							length: linesPerItem,
						},
						(_, index) => ({
							weight: 1,
							...LineSchema.parse({
								uid: `${item.uid}:line:${index}`,
								title: 'Output "quoted"',
								description:
									"A representative authored line with escaped text.\n".repeat(2),
								input: [],
							}),
						}),
					),
				},
			},
		})),
	};
	// Canonical Line fields alone exceed the SDK budget; serialized input needs its larger budget.
	expect(
		items.length * linesPerItem * Object.keys(input.items[0]!.patch.interval.lines[0]!).length,
	).toBeGreaterThan(McpInputLimits.toolElements);
	const arguments_ = jsonToolInputFn(input);
	expect(
		Buffer.byteLength(
			JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "tools/call",
				params: {
					name: "edit_items",
					arguments: arguments_,
				},
			}),
		),
	).toBeLessThan(McpInputLimits.requestBodyBytes);
	const result = await client.callTool({
		name: "edit_items",
		arguments: arguments_,
	});
	expect(result.isError).not.toBe(true);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(
		readTimerLinesFn(saved?.config.itemById.get(items[0]!.uid) ?? {}, "interval"),
	).toHaveLength(linesPerItem);
	expect(saved?.revision).toBeGreaterThan(project.revision);
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(project.projectId);
});
