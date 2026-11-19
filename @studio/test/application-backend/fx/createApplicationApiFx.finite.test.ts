import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import {
	createMcpHarness,
	cleanupMcpHarnesses,
} from "~test/authoring-mcp/http/support/createMcpHarness";
import { createBackendClientsFx } from "~studio/application-backend/fx/createBackendClientsFx";

import { createApplicationApiTestHarnessFx } from "./createApplicationApiFx.test/createApplicationApiTestHarnessFx";
import { createDelayedBodyFn } from "./createApplicationApiFx.test/createSessionHarnessFn";

afterEach(cleanupMcpHarnesses);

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
		const pending = api.fetch(new Request("http://localhost/api/studio-mcp/context/set", init));
		await input.reading;
		const current = clients.connectFn(id);
		input.releaseFn();
		expect((await pending).status).toBe(409);
		expect(setContextFn).not.toHaveBeenCalled();
		expect(clients.isActiveFn(id)).toBe(true);
		const accepted = await api.request("/api/studio-mcp/context/set", {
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
