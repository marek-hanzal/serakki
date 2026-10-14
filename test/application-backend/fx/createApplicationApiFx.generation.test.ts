import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { cleanupMcpHarnesses } from "~test/authoring-mcp/http/support/createMcpHarness";
import {
	createSessionHarnessFn,
	createDelayedBodyFn,
	unusedSaves,
} from "./createApplicationApiFx.test/createSessionHarnessFn";

afterEach(cleanupMcpHarnesses);

it("rejects a delayed body from an old SSE generation while keeping the active app identity usable", async () => {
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
		input.releaseFn();
		expect((await pending).status).toBe(409);
		expect(written).not.toHaveBeenCalled();
		expect(clients.isActiveFn(id)).toBe(true);
		expect(released).not.toHaveBeenCalled();
		expect(
			(
				await api.request(path, {
					method: "POST",
					headers: {
						"x-serakki-client": id,
						"x-serakki-generation": successor.generation,
					},
					body: "new save",
				})
			).status,
		).toBe(200);
		expect(written).toHaveBeenCalledTimes(1);
	} finally {
		clients.closeFn();
	}
});
