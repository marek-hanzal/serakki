import { connect } from "node:net";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import { createEditorMcpOwnershipFx } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	createMcpHost,
	createTestStorage,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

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
		expect(ownership.readLocalStatusFn()).toEqual({
			type: "inactive",
		});
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).toBe(404);
		const metadata = await fetch(
			`http://127.0.0.1:${port}/.well-known/oauth-authorization-server/api/oauth`,
		);
		expect(metadata.status).toBe(200);

		const starts = await Promise.all([
			Effect.runPromise(ownership.startLocalFx),
			Effect.runPromise(ownership.startLocalFx),
		]);
		expect(starts.map(({ overview }) => overview.local)).toEqual([
			{
				type: "ready",
			},
			{
				type: "ready",
			},
		]);
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).not.toBe(404);
		expect(await sendRawRequest(port, "//[")).toMatch(/^HTTP\/1\.1 400/);

		await Effect.runPromise(ownership.stopLocalFx);
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).toBe(404);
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
				storage: await createTestStorage(),
				runPromiseFn: Effect.runPromise,
				tunnel: {
					openFx: () => Effect.fail(new Error("Unexpected tunnel start.")),
				},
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
		expect((await fetch(`http://127.0.0.1:${host.port}/api/mcp`)).status).toBe(404);
	});
});
