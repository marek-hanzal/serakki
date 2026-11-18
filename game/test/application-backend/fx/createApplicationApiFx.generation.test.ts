import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { cleanupMcpHarnesses } from "~test/authoring-mcp/http/support/createMcpHarness";
import {
	createSessionHarnessFn,
	createDelayedBodyFn,
	unusedSaves,
} from "./createApplicationApiFx.test/createSessionHarnessFn";

afterEach(cleanupMcpHarnesses);

it("accepts a finite save across local SSE reconnect and without any event channel", async () => {
	const written = vi.fn();
	const released = vi.fn(async (_id: string) => {});
	const { api, clients } = await createSessionHarnessFn(
		{
			...unusedSaves,
			writeFx: () => Effect.sync(written),
		},
		released,
	);
	const id = crypto.randomUUID();
	await api.request("/api/client/open", {
		method: "POST",
		headers: {
			"x-serakki-client": id,
		},
	});
	const oldClient = clients.connectFn(id);
	const input = createDelayedBodyFn("old save");
	const path = `http://localhost/api/saves/write?packageId=${encodeURIComponent(JSON.stringify("game"))}`;
	const init = {
		method: "POST",
		headers: {
			"x-serakki-client": id,
			"x-serakki-generation": oldClient.generation,
		},
		body: input.body,
		duplex: "half",
	};
	try {
		const pending = api.fetch(new Request(path, init));
		await input.reading;
		clients.disconnectFn(oldClient);
		const successor = clients.connectFn(id);
		clients.disconnectFn(successor);
		input.releaseFn();
		expect((await pending).status).toBe(200);
		expect(written).toHaveBeenCalledTimes(1);
		expect(clients.isActiveFn(id)).toBe(true);
		expect(released).not.toHaveBeenCalled();
		expect(
			(
				await api.request(path, {
					method: "POST",
					headers: {
						"x-serakki-client": id,
					},
					body: "new save",
				})
			).status,
		).toBe(200);
		expect(written).toHaveBeenCalledTimes(2);
	} finally {
		clients.closeFn();
	}
});
