import { setClientTestBaseUrlFn } from "./createBackendConnectionFx.test/mockClientServerFunctions";
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";

it("keeps finite client requests independent of native ownership", async () => {
	const baseUrl = "https://data.serakki.test/api";
	setClientTestBaseUrlFn(baseUrl);
	const scope = Effect.runSync(Scope.make());
	const clientId = crypto.randomUUID();
	const fetchFn = vi.fn<typeof fetch>(async () => Response.json(null));
	const connection = await Effect.runPromise(
		createBackendConnectionFx({
			baseUrl,
			localClient: false,
			clientId,
			fetchFn,
		}).pipe(Scope.provide(scope)),
	);
	try {
		await Effect.runPromise(connection.readyFx);
		await connection.fetchFn(`${baseUrl}/read`);
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(fetchFn.mock.calls.map(([input]) => String(input))).toEqual([
			`${baseUrl}/read`,
		]);
		for (const [, init] of fetchFn.mock.calls)
			expect(new Headers(init?.headers).get("x-serakki-client")).toBe(clientId);
		await expect(Effect.runPromise(connection.readyFx)).rejects.toThrow("closed");
		await expect(connection.fetchFn(`${baseUrl}/late`)).rejects.toThrow("closed");
		expect(fetchFn).toHaveBeenCalledTimes(1);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
