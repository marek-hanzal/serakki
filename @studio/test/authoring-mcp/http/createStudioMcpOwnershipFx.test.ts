import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as serverFactory from "~studio/authoring-mcp/fx/createServerFx";
import { createStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createStudioMcpOwnershipFx";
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

describe("createStudioMcpOwnershipFx", () => {
	it("gates the MCP route without stopping the application listener", async () => {
		const { ownership, port } = await createMcpHarness();
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).toBe(503);
		await Effect.runPromise(ownership.startLocalFx);
		await connectMcpClient(port);

		await Effect.runPromise(ownership.stopLocalFx);
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).toBe(503);
		expect((await fetch(`http://127.0.0.1:${port}/other`)).status).toBe(404);
	});

	it("keeps MCP unavailable when Studio persistence failed", async () => {
		const host = await createMcpHost();
		const ownership = Effect.runSync(
			createStudioMcpOwnershipFx({
				port: host.port,
				boardCommandFx: () => Effect.fail(new Error("Board is unavailable in this test.")),
				studio: {
					type: "unavailable",
					message: "Studio storage failed.",
				},
				notifyOverviewChangedFn: () => undefined,
				notifyProjectChangedFn: () => undefined,
				runPromiseFn: Effect.runPromise,
			}).pipe(Effect.provide(TestEngineImageLayer)),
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
			code: "STUDIO_STORAGE_UNAVAILABLE",
		});
		expect(
			await (await fetch(`http://127.0.0.1:${host.port}/api/mcp/status`)).json(),
		).toMatchObject({
			local: {
				code: "STUDIO_STORAGE_UNAVAILABLE",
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
