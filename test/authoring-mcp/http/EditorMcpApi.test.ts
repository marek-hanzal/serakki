import { Effect, Queue } from "effect";
import { Hono } from "hono";
import { expect, it, vi } from "vitest";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import { createEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createEditorMcpRequestBridgeFx";
import { EditorMcpApi } from "~/authoring-mcp/http/EditorMcpApi";
import type { ServerOwnership } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";

it("rejects an old context body after reconnect without replacing or aborting the successor Board owner", async () => {
	const clients = Effect.runSync(createBackendClientsFx());
	const bridge = Effect.runSync(
		createEditorMcpRequestBridgeFx({
			clients,
			writeDiagnosticRecordFx: () => Effect.void,
		}),
	);
	const oldClient = clients.connectFn(crypto.randomUUID());
	let projectContext: string | undefined;
	const unusedFx = Effect.die("Unexpected MCP ownership operation.");
	const ownership: ServerOwnership = {
		handleRequestFn: () => false,
		readLocalStatusFn: () => ({
			type: "inactive",
		}),
		readOverviewFx: unusedFx,
		publishOverviewFx: unusedFx,
		configureFx: () => unusedFx,
		startLocalFx: unusedFx,
		stopLocalFx: unusedFx,
		startRemoteFx: unusedFx,
		stopRemoteFx: unusedFx,
		resetRemoteAuthFx: unusedFx,
		readProjectContextFn: () => projectContext,
		setProjectContextFn: (projectId) => {
			projectContext = projectId;
		},
		clearProjectContextFn: () => {
			projectContext = undefined;
		},
		resetProjectContextFn: () => {
			projectContext = undefined;
		},
		closeFx: Effect.void,
		closeSyncFn: () => {},
	};
	const backend = {
		ownership,
		bridge,
		setContextFn: (client, projectId) => {
			ownership.setProjectContextFn(projectId);
			bridge.setOwnerFn(client, projectId);
		},
		clearContextFn: (client, projectId) => {
			ownership.clearProjectContextFn(projectId);
			bridge.clearOwnerFn(client, projectId);
		},
	} satisfies EditorMcpApi.Backend;
	const setContext = vi.spyOn(backend, "setContextFn");
	let enteredFn: (() => void) | undefined;
	const entered = new Promise<void>((resolve) => {
		enteredFn = resolve;
	});
	const app = new Hono<EditorMcpApi.Env>()
		.use("*", async (c, next) => {
			const client = clients.readFn(
				c.req.header("x-client") ?? "",
				c.req.header("x-generation"),
			);
			if (client === undefined) return c.json(null, 409);
			c.set("runPromiseFn", Effect.runPromise);
			c.set("mcpBackend", backend);
			c.set("backendClient", client);
			c.set("isClientActiveFn", () => clients.readFn(client.id) === client);
			if (client === oldClient) enteredFn?.();
			await next();
		})
		.route("/api/editor-mcp", EditorMcpApi);
	let releaseFn: (() => void) | undefined;
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			releaseFn = () => {
				controller.enqueue(new TextEncoder().encode('{"projectId":"A"}'));
				controller.close();
				releaseFn = undefined;
			};
		},
	});
	const init = {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"x-client": oldClient.id,
			"x-generation": oldClient.generation,
		},
		body,
		duplex: "half",
	};
	try {
		const oldRequest = app.fetch(
			new Request("http://localhost/api/editor-mcp/context/set", init),
		);
		await entered;
		const successor = clients.connectFn(oldClient.id);
		const replacement = await app.request("/api/editor-mcp/context/set", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-client": successor.id,
				"x-generation": successor.generation,
			},
			body: '{"projectId":"B"}',
		});
		expect(replacement.status).toBe(200);
		const board = Effect.runPromise(bridge.runFx("B", []));
		const event = await Effect.runPromise(Queue.take(successor.events));
		if (event.type !== "mcp-request") throw new Error("Missing successor Board request.");
		let settled = false;
		void board.then(() => {
			settled = true;
		});
		releaseFn?.();
		expect((await oldRequest).status).toBe(409);
		expect(ownership.readProjectContextFn()).toBe("B");
		expect(setContext).toHaveBeenCalledExactlyOnceWith(successor, "B");
		expect(settled).toBe(false);
		const result = {
			status: "success",
			steps: [],
			screenshots: [],
			text: "done",
		} as const;
		bridge.respondFn(successor, {
			id: event.request.id,
			result,
		});
		await expect(board).resolves.toEqual(result);
	} finally {
		releaseFn?.();
		bridge.closeFn();
		clients.closeFn();
	}
});
