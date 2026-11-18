import { setClientTestBaseUrlFn } from "./createBackendConnectionFx.test/mockClientServerFunctions";
import { Effect, Exit, Scope } from "effect";
import { expect, it, onTestFinished, vi } from "vitest";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

it("binds the native client before opening and keeps finite requests independent of event readiness", async () => {
	const baseUrl = "https://data.serakki.test/api";
	setClientTestBaseUrlFn(baseUrl);
	const scope = Effect.runSync(Scope.make());
	const clientId = crypto.randomUUID();
	const bindClientFn = vi.fn(async (_id: string) => {});
	const fetchFn = vi
		.spyOn(globalThis, "fetch")
		.mockImplementation(async () => Response.json(null));
	onTestFinished(async () => {
		try {
			await Effect.runPromise(Scope.close(scope, Exit.void));
		} finally {
			fetchFn.mockRestore();
		}
	});
	const connection = await Effect.runPromise(
		createBackendConnectionFx({
			baseUrl,
			bindClientFn,
		}).pipe(
			Effect.provideService(RuntimeIdentityFx, Effect.succeed(clientId)),
			Scope.provide(scope),
		),
	);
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
});
