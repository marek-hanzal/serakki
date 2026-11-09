import { setClientTestBaseUrlFn } from "./createBackendConnectionFx.test/mockClientServerFunctions";
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";

it("binds the native client before opening and keeps finite requests independent of event readiness", async () => {
	const baseUrl = "https://data.serakki.test/api";
	setClientTestBaseUrlFn(baseUrl);
	const scope = Effect.runSync(Scope.make());
	const clientId = crypto.randomUUID();
	const bindClientFn = vi.fn(async (_id: string) => {});
	const fetchFn = vi.fn<typeof fetch>(async () => Response.json(null));
	const connection = await Effect.runPromise(
		createBackendConnectionFx({
			baseUrl,
			bindClientFn,
			clientId,
			fetchFn,
		}).pipe(Scope.provide(scope)),
	);
	try {
		await Effect.runPromise(connection.readyFx);
		await connection.fetchFn(`${baseUrl}/read`);
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(bindClientFn).toHaveBeenCalledExactlyOnceWith(clientId);
		expect(bindClientFn).toHaveBeenCalledBefore(fetchFn);
		expect(fetchFn.mock.calls.map(([input]) => String(input))).toEqual([
			`${baseUrl}/client/open`,
			`${baseUrl}/events`,
			`${baseUrl}/read`,
			`${baseUrl}/client/close`,
		]);
		for (const [, init] of fetchFn.mock.calls)
			expect(new Headers(init?.headers).get("x-serakki-client")).toBe(clientId);
		await expect(Effect.runPromise(connection.readyFx)).rejects.toThrow("closed");
		await expect(connection.fetchFn(`${baseUrl}/late`)).rejects.toThrow("closed");
		expect(fetchFn).toHaveBeenCalledTimes(4);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
