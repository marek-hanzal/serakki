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
	it("serves MCP as soon as Studio storage is ready, without claiming other listener paths", async () => {
		const { port } = await createMcpHarness();
		await connectMcpClient(port);
		expect(await (await fetch(`http://127.0.0.1:${port}/api/mcp/status`)).json()).toMatchObject(
			{
				local: {
					code: "MCP_READY",
				},
			},
		);
		expect((await fetch(`http://127.0.0.1:${port}/other`)).status).toBe(404);
	});

	it("keeps MCP unavailable when Studio persistence failed", async () => {
		const host = await createMcpHost();
		const ownership = Effect.runSync(
			createStudioMcpOwnershipFx({
				boardCommandFx: () => Effect.fail(new Error("Board is unavailable in this test.")),
				studio: {
					type: "unavailable",
					message: "Studio storage failed.",
				},
				notifyProjectChangedFn: () => undefined,
				runPromiseFn: Effect.runPromise,
			}).pipe(Effect.provide(TestEngineImageLayer)),
		);
		host.attachFn(ownership);
		registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
		const response = await fetch(`http://127.0.0.1:${host.port}/api/mcp`);
		expect(response.status).toBe(503);
		expect(await response.json()).toMatchObject({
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

	it("reports an initialization failure on the route and the status endpoint", async () => {
		vi.spyOn(serverFactory, "createServerFx").mockImplementationOnce(() =>
			Effect.fail(new Error("Initialization failed.")),
		);
		const records: Array<{
			readonly level: string;
			readonly message: string;
			readonly body: string;
		}> = [];
		const { port } = await createMcpHarness(Effect.runPromise, undefined, (record) =>
			Effect.sync(() => {
				records.push(record);
			}),
		);
		expect(records).toEqual([
			expect.objectContaining({
				level: "error",
				message: "Studio MCP could not start",
				body: expect.stringContaining("Initialization failed."),
			}),
		]);
		const response = await fetch(`http://127.0.0.1:${port}/api/mcp`);
		expect(response.status).toBe(503);
		expect(await response.json()).toMatchObject({
			code: "MCP_INITIALIZATION_FAILED",
		});
		expect(await (await fetch(`http://127.0.0.1:${port}/api/mcp/status`)).json()).toMatchObject(
			{
				local: {
					code: "MCP_INITIALIZATION_FAILED",
				},
			},
		);
	});
});
