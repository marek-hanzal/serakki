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
	createProjectRepository,
	registerMcpCleanup,
} from "./support/createMcpHarness";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";

afterEach(cleanupMcpHarnesses);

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
		const { port } = await createMcpHarness({
			writeMcpLogFx: (record) =>
				Effect.sync(() => {
					records.push(record);
				}),
		});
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

	it("interrupts an in-flight tool before close settles", async () => {
		const repository = await createProjectRepository();
		let announceReadFn: () => void = () => undefined;
		const readStarted = new Promise<void>((resolveFn) => {
			announceReadFn = resolveFn;
		});
		let finalized = false;
		const blockingRepository: OwnedStudioProjectRepository = {
			...repository,
			writeProjectSnapshotFx: () => Effect.die("Unexpected native publication write."),
			readProjectSnapshotFx: () =>
				Effect.sync(announceReadFn).pipe(
					Effect.andThen(Effect.never),
					Effect.ensuring(Effect.sync(() => (finalized = true))),
				),
		};
		const host = await createMcpHost();
		const ownership = await Effect.runPromise(
			createStudioMcpOwnershipFx({
				boardCommandFx: () => Effect.fail(new Error("Board is unavailable in this test.")),
				studio: {
					type: "ready",
					repository: blockingRepository,
				},
				notifyProjectChangedFn: () => undefined,
			}).pipe(Effect.provide(TestEngineImageLayer)),
		);
		host.attachFn(ownership);
		registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
		ownership.setProjectContextFn("blocked-project");
		const client = await connectMcpClient(host.port);
		const call = client
			.callTool({
				name: "project",
				arguments: {},
			})
			.catch(() => undefined);

		await readStarted;
		await Effect.runPromise(ownership.closeFx);
		expect(finalized).toBe(true);
		await call;
	});
});
