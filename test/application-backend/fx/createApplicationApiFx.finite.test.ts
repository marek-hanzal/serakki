import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import {
	createMcpHarness,
	cleanupMcpHarnesses,
} from "~test/authoring-mcp/http/support/createMcpHarness";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import { createApplicationApiTestHarnessFx } from "./createApplicationApiFx.test/createApplicationApiTestHarnessFx";
import {
	createDelayedBodyFn,
	unusedSaves,
} from "./createApplicationApiFx.test/createSessionHarnessFn";

afterEach(cleanupMcpHarnesses);

it("serves finite Game and Editor data without registering local events, MCP or optimization", async () => {
	const { ownership, repository } = await createMcpHarness();
	const clients = Effect.runSync(createBackendClientsFx());
	const readGameFn = vi.fn();
	let saved = new Uint8Array();
	const api = Effect.runSync(
		createApplicationApiTestHarnessFx(
			ownership,
			{
				type: "ready",
				repository,
			},
			{
				clients,
				localEvents: false,
				projectBackend: {
					diagnostics: {
						writeApplicationFx: () => Effect.void,
					},
				},
				readGameFn,
				saves: {
					...unusedSaves,
					writeFx: (_key, bytes) =>
						Effect.sync(() => {
							saved = Uint8Array.from(bytes);
						}),
					readFx: () => Effect.succeed(saved),
				},
			},
		),
	);
	const id = crypto.randomUUID();
	const headers = {
		"x-serakki-client": id,
	};
	try {
		expect(
			(
				await api.request("/api/client/open", {
					method: "POST",
					headers,
				})
			).status,
		).toBe(200);
		for (const { path, method } of [
			{
				path: "/api/events",
				method: "GET",
			},
			{
				path: "/api/mcp",
				method: "POST",
			},
			{
				path: "/api/editor-mcp/overview",
				method: "GET",
			},
			{
				path: "/api/projects/resources/optimize",
				method: "POST",
			},
		])
			expect(
				(
					await api.request(path, {
						method,
						headers,
					})
				).status,
			).toBe(404);
		expect(
			(
				await api.request("/api/games/read", {
					method: "POST",
					headers: {
						...headers,
						"content-type": "application/json",
					},
					body: '{"packageId":"game"}',
				})
			).status,
		).toBe(200);
		expect(readGameFn).toHaveBeenCalledExactlyOnceWith("game", id);
		const query = `packageId=${encodeURIComponent(JSON.stringify("game"))}`;
		expect(
			(
				await api.request(`/api/saves/write?${query}`, {
					method: "POST",
					headers,
					body: "save",
				})
			).status,
		).toBe(200);
		expect(
			await (
				await api.request(`/api/saves/read?${query}`, {
					headers,
				})
			).text(),
		).toBe("save");
		const created = await api.request("/api/projects/create", {
			method: "POST",
			headers: {
				...headers,
				"content-type": "application/json",
			},
			body: '{"projectId":"finite-project"}',
		});
		expect(created.status, JSON.stringify(await created.clone().json())).toBe(200);
		expect(await created.json()).toMatchObject({
			type: "success",
			value: {
				projectId: "finite-project",
			},
		});
		expect(await Effect.runPromise(repository.readProjectFx("finite-project"))).not.toBeNull();
		expect(clients.readFn(id)).toBeUndefined();
	} finally {
		clients.closeFn();
	}
});

it("rejects a delayed MCP context body after reconnect while the finite session stays active", async () => {
	const { ownership, repository } = await createMcpHarness();
	const clients = Effect.runSync(createBackendClientsFx());
	const setContextFn = vi.fn();
	const api = Effect.runSync(
		createApplicationApiTestHarnessFx(
			ownership,
			{
				type: "ready",
				repository,
			},
			{
				clients,
				mcpBackend: {
					setContextFn,
				},
			},
		),
	);
	const id = crypto.randomUUID();
	await api.request("/api/client/open", {
		method: "POST",
		headers: {
			"x-serakki-client": id,
		},
	});
	const previous = clients.connectFn(id);
	const input = createDelayedBodyFn('{"projectId":"old-project"}');
	const init = {
		method: "POST",
		headers: {
			"x-serakki-client": id,
			"x-serakki-generation": previous.generation,
			"content-type": "application/json",
		},
		body: input.body,
		duplex: "half",
	};
	try {
		const pending = api.fetch(new Request("http://localhost/api/editor-mcp/context/set", init));
		await input.reading;
		const current = clients.connectFn(id);
		input.releaseFn();
		expect((await pending).status).toBe(409);
		expect(setContextFn).not.toHaveBeenCalled();
		expect(clients.isActiveFn(id)).toBe(true);
		const accepted = await api.request("/api/editor-mcp/context/set", {
			method: "POST",
			headers: {
				...init.headers,
				"x-serakki-generation": current.generation,
			},
			body: '{"projectId":"current-project"}',
		});
		expect(accepted.status).toBe(200);
		expect(setContextFn).toHaveBeenCalledExactlyOnceWith(current, "current-project");
	} finally {
		clients.closeFn();
	}
});
