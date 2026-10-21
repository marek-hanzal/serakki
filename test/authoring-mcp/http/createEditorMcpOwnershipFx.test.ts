import { connect } from "node:net";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as serverFactory from "~/authoring-mcp/fx/createServerFx";
import { createEditorMcpOwnershipFx } from "~/authoring-mcp/fx/createEditorMcpOwnershipFx";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	createMcpHost,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

const sendRawRequest = (port: number, target: string) =>
	new Promise<string>((resolve, reject) => {
		const socket = connect(port, "127.0.0.1");
		let response = "";
		socket.setEncoding("utf8");
		socket.once("error", reject);
		socket.on("data", (chunk) => {
			response += chunk;
		});
		socket.once("end", () => resolve(response));
		socket.once("connect", () => {
			socket.end(
				`GET ${target} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`,
			);
		});
	});

describe("createEditorMcpOwnershipFx", () => {
	it("gates the MCP route without stopping the application listener", async () => {
		const { ownership, port } = await createMcpHarness();
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).toBe(503);
		await Effect.runPromise(ownership.startLocalFx);
		await connectMcpClient(port);
		expect(await sendRawRequest(port, "//[")).toMatch(/^HTTP\/1\.1 400/);

		await Effect.runPromise(ownership.stopLocalFx);
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).toBe(503);
		expect((await fetch(`http://127.0.0.1:${port}/other`)).status).toBe(404);
	});

	it("keeps MCP unavailable when editor persistence failed", async () => {
		const host = await createMcpHost();
		const ownership = Effect.runSync(
			createEditorMcpOwnershipFx({
				port: host.port,
				boardCommandFx: () => Effect.fail(new Error("Board is unavailable in this test.")),
				editor: {
					type: "unavailable",
					message: "Editor storage failed.",
				},
				notifyOverviewChangedFn: () => undefined,
				notifyProjectChangedFn: () => undefined,
				runPromiseFn: Effect.runPromise,
			}),
		);
		host.attachFn(ownership);
		registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
		await expect(Effect.runPromise(ownership.startLocalFx)).resolves.toMatchObject({
			overview: {
				local: {
					type: "unavailable",
				},
			},
		});
		expect((await fetch(`http://127.0.0.1:${host.port}/api/mcp`)).status).toBe(503);
		expect(await (await fetch(`http://127.0.0.1:${host.port}/api/mcp`)).json()).toMatchObject({
			code: "EDITOR_STORAGE_UNAVAILABLE",
		});
		expect(
			await (await fetch(`http://127.0.0.1:${host.port}/api/mcp/status`)).json(),
		).toMatchObject({
			local: {
				code: "EDITOR_STORAGE_UNAVAILABLE",
			},
		});
	});
	it("reports initialization failure and recovers on retry without a stale status cache", async () => {
		const { ownership, port } = await createMcpHarness();
		vi.spyOn(serverFactory, "createServerFx").mockImplementationOnce(() =>
			Effect.fail(new Error("Initialization failed.")),
		);
		await Effect.runPromise(ownership.startLocalFx);
		const response = await fetch(`http://127.0.0.1:${port}/api/mcp`);
		expect(response.status).toBe(503);
		expect(await response.json()).toMatchObject({
			code: "MCP_INITIALIZATION_FAILED",
		});
		await Effect.runPromise(ownership.startLocalFx);
		expect(await (await fetch(`http://127.0.0.1:${port}/api/mcp/status`)).json()).toMatchObject(
			{
				local: {
					code: "MCP_READY",
				},
			},
		);
	});
});
