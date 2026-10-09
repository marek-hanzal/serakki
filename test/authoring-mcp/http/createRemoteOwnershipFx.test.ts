import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createEditorMcpOwnershipFx } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import type { McpTunnel } from "~/authoring-mcp/tunnel/McpTunnel";
import {
	cleanupMcpHarnesses,
	createMcpHost,
	createProjectRepository,
	createTestStorage,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const createRemoteOwnership = async (
	checkRemoteFx: createEditorMcpOwnershipFx.Props["checkRemoteFx"] = () => Effect.void,
) => {
	const repository = await createProjectRepository();
	const host = await createMcpHost();
	const storage = await createTestStorage({
		authtoken: "ngrok-token",
		domain: "stable-example.ngrok-free.app",
	});
	const opened: Array<{
		readonly authtoken: string;
		readonly domain: string;
		readonly port: number;
	}> = [];
	const closeTunnel = vi.fn();
	let disconnectTunnel: () => void = () => undefined;
	const tunnel: McpTunnel = {
		openFx: (options) =>
			Effect.sync(() => {
				opened.push(options);
				let finish: () => void = () => undefined;
				const joined = new Promise<void>((resolve) => {
					finish = resolve;
				});
				disconnectTunnel = finish;
				return {
					url: new URL(`https://${options.domain}`),
					closedFx: Effect.promise(() => joined),
					closeFx: Effect.sync(() => {
						closeTunnel();
						finish();
					}),
				};
			}),
	};
	const ownership = Effect.runSync(
		createEditorMcpOwnershipFx({
			port: host.port,
			boardCommandFx: () => Effect.fail(new Error("Board is unavailable in this test.")),
			checkRemoteFx,
			editor: {
				type: "ready",
				repository,
			},
			notifyOverviewChangedFn: () => undefined,
			notifyProjectChangedFn: () => undefined,
			storage,
			runPromiseFn: Effect.runPromise,
			tunnel,
		}),
	);
	host.attachFn(ownership);
	registerMcpCleanup(() => Effect.runPromise(ownership.closeFx));
	return {
		storage,
		closeTunnel,
		disconnectTunnel: () => disconnectTunnel(),
		opened,
		ownership,
		port: host.port,
	};
};

describe("Remote Editor MCP ownership", () => {
	it("opens and closes the protected MCP route without Local MCP", async () => {
		const { ownership, port } = await createRemoteOwnership();
		await Effect.runPromise(ownership.startRemoteFx);
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).toBe(401);
		expect(await (await fetch(`http://127.0.0.1:${port}/api/mcp/status`)).json()).toMatchObject(
			{
				remoteEnabled: true,
				local: {
					code: "MCP_DISABLED",
				},
			},
		);
		await Effect.runPromise(ownership.stopRemoteFx);
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).toBe(503);
	});

	it("requires OAuth on the same MCP route while Remote is enabled, even on localhost", async () => {
		const { storage, closeTunnel, opened, ownership, port } = await createRemoteOwnership();
		await Effect.runPromise(ownership.startLocalFx);
		const local = await fetch(`http://127.0.0.1:${port}/api/mcp`);
		expect(local.status).not.toBe(401);
		const remote = await Effect.runPromise(ownership.startRemoteFx);
		expect(remote.overview.remote).toEqual({
			type: "ready",
			url: "https://stable-example.ngrok-free.app/api/mcp",
		});
		expect(opened).toEqual([
			{
				authtoken: "ngrok-token",
				domain: "stable-example.ngrok-free.app",
				port,
			},
		]);
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).toBe(401);
		await Effect.runPromise(ownership.stopRemoteFx);
		expect(closeTunnel).toHaveBeenCalledOnce();
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).not.toBe(401);
		const password = remote.overview.remotePassword;
		await Effect.runPromise(ownership.resetRemoteAuthFx);
		expect(await Effect.runPromise(storage.verifySecretFx(password))).toBe(false);
	});

	it("closes the tunnel and returns to Local policy after an unexpected disconnect", async () => {
		const { closeTunnel, disconnectTunnel, ownership, port } = await createRemoteOwnership();
		await Effect.runPromise(ownership.startLocalFx);
		await Effect.runPromise(ownership.startRemoteFx);
		disconnectTunnel();
		await expect
			.poll(async () => (await Effect.runPromise(ownership.readOverviewFx)).remote.type)
			.toBe("unavailable");
		expect(closeTunnel).toHaveBeenCalledOnce();
		expect((await fetch(`http://127.0.0.1:${port}/api/mcp`)).status).not.toBe(401);
	});

	it("retains the password after tunnel health failure", async () => {
		const { storage, ownership } = await createRemoteOwnership(() =>
			Effect.fail(new Error("unavailable")),
		);
		const failed = await Effect.runPromise(ownership.startRemoteFx);
		expect(failed.overview.remote.type).toBe("unavailable");
		expect(
			await Effect.runPromise(storage.verifySecretFx(failed.overview.remotePassword)),
		).toBe(true);
	});
});
