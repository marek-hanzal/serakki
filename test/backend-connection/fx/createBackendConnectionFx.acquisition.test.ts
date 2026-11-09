import "~test/application-backend/serverfn/mockStartServerFunctions";
import { setClientTestBaseUrlFn } from "./createBackendConnectionFx.test/mockClientServerFunctions";
import { createServer, type RequestListener } from "node:http";
import { Cause, Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { toNodeHandler } from "srvx/node";
import { afterEach, expect, it, vi } from "vitest";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { cleanupMcpHarnesses } from "~test/authoring-mcp/http/support/createMcpHarness";
import {
	createSessionHarnessFn,
	unusedSaves,
} from "~test/application-backend/fx/createApplicationApiFx.test/createSessionHarnessFn";

afterEach(cleanupMcpHarnesses);

const startServerFn = async (fetchFn: (request: Request) => Response | Promise<Response>) => {
	const listener = toNodeHandler(fetchFn);
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: srvx declares a Node/HTTP2 intersection; this listener only supplies Node HTTP requests.
	const server = createServer(listener as RequestListener);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Missing TCP address");
	return {
		baseUrl: `http://127.0.0.1:${address.port}/api`,
		closeFn: async () => {
			server.closeAllConnections();
			await new Promise<void>((resolve) => server.close(() => resolve()));
		},
	};
};

it.each([
	"fiber interruption",
	"scope closure",
] as const)(
	"cancels a queued opening by %s before it can evict the owner of an admitted write",
	async (cancellation) => {
		const entered = Effect.runSync(Deferred.make<void>());
		const finish = Effect.runSync(Deferred.make<void>());
		const released = vi.fn(async (_id: string) => {});
		const { api, clients } = await createSessionHarnessFn(
			{
				...unusedSaves,
				writeFx: () =>
					Effect.gen(function* () {
						yield* Deferred.succeed(entered, undefined);
						yield* Deferred.await(finish);
					}),
			},
			released,
		);
		const idA = crypto.randomUUID();
		const idB = crypto.randomUUID();
		const opening = Effect.runSync(Deferred.make<void>());
		const aborted = Effect.runSync(Deferred.make<void>());
		const settled = Effect.runSync(Deferred.make<void>());
		const eventsB = vi.fn();
		const server = await startServerFn(async (request) => {
			const isOpeningB =
				new URL(request.url).pathname === "/api/client/open" &&
				request.headers.get("x-serakki-client") === idB;
			if (isOpeningB) {
				request.signal.addEventListener(
					"abort",
					() => Effect.runSync(Deferred.succeed(aborted, undefined)),
					{
						once: true,
					},
				);
				Effect.runSync(Deferred.succeed(opening, undefined));
			}
			if (
				new URL(request.url).pathname === "/api/events" &&
				request.headers.get("x-serakki-client") === idB
			)
				eventsB();
			const response = await api.fetch(request);
			if (isOpeningB) Effect.runSync(Deferred.succeed(settled, undefined));
			return response;
		});
		setClientTestBaseUrlFn(server.baseUrl);
		const scope = Effect.runSync(Scope.make());
		try {
			await fetch(`${server.baseUrl}/client/open`, {
				method: "POST",
				headers: {
					"x-serakki-client": idA,
				},
			});
			const owner = clients.connectFn(idA);
			const write = fetch(
				`${server.baseUrl}/saves/write?packageId=${encodeURIComponent(JSON.stringify("game"))}`,
				{
					method: "POST",
					headers: {
						"x-serakki-client": idA,
						"x-serakki-generation": owner.generation,
					},
					body: "accepted save",
				},
			);
			await Effect.runPromise(Deferred.await(entered));
			const acquisition = Effect.runFork(
				createBackendConnectionFx({
					bindClientFn: async () => {},
					baseUrl: server.baseUrl,
				}).pipe(
					Effect.provideService(RuntimeIdentityFx, Effect.succeed(idB)),
					Scope.provide(scope),
				),
			);
			await Effect.runPromise(Deferred.await(opening));
			if (cancellation === "fiber interruption") {
				await Effect.runPromise(Fiber.interrupt(acquisition));
				await Effect.runPromise(Deferred.await(aborted));
			}
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await Effect.runPromise(Deferred.await(aborted));
			const exit = await Effect.runPromise(Fiber.await(acquisition));
			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			expect(clients.isActiveFn(idA)).toBe(true);
			expect(clients.readFn(idA)).toBe(owner);
			expect(released).not.toHaveBeenCalled();
			Effect.runSync(Deferred.succeed(finish, undefined));
			expect((await write).status).toBe(200);
			await Effect.runPromise(Deferred.await(settled));
			expect(clients.isActiveFn(idA)).toBe(true);
			expect(clients.isActiveFn(idB)).toBe(false);
			expect(clients.readFn(idA)).toBe(owner);
			expect(released).not.toHaveBeenCalled();
			expect(eventsB).not.toHaveBeenCalled();
		} finally {
			Effect.runSync(Deferred.succeed(finish, undefined));
			await Effect.runPromise(Scope.close(scope, Exit.void));
			clients.closeFn();
			await server.closeFn();
		}
	},
);

it("releases an accepted opening when its acquisition is interrupted before the HTTP response arrives", async () => {
	const released = vi.fn(async (_id: string) => {});
	const { api, clients } = await createSessionHarnessFn(unusedSaves, released);
	const idA = crypto.randomUUID();
	const idB = crypto.randomUUID();
	const accepted = Effect.runSync(Deferred.make<void>());
	const respond = Effect.runSync(Deferred.make<void>());
	const eventsB = vi.fn();
	const server = await startServerFn(async (request) => {
		const response = await api.fetch(request);
		if (
			new URL(request.url).pathname === "/api/client/open" &&
			request.headers.get("x-serakki-client") === idB
		) {
			Effect.runSync(Deferred.succeed(accepted, undefined));
			await Effect.runPromise(Deferred.await(respond));
		}
		if (
			new URL(request.url).pathname === "/api/events" &&
			request.headers.get("x-serakki-client") === idB
		)
			eventsB();
		return response;
	});
	setClientTestBaseUrlFn(server.baseUrl);
	const scope = Effect.runSync(Scope.make());
	try {
		await fetch(`${server.baseUrl}/client/open`, {
			method: "POST",
			headers: {
				"x-serakki-client": idA,
			},
		});
		const acquisition = Effect.runFork(
			createBackendConnectionFx({
				bindClientFn: async () => {},
				baseUrl: server.baseUrl,
			}).pipe(
				Effect.provideService(RuntimeIdentityFx, Effect.succeed(idB)),
				Scope.provide(scope),
			),
		);
		await Effect.runPromise(Deferred.await(accepted));
		expect(clients.isActiveFn(idB)).toBe(true);
		await Effect.runPromise(Fiber.interrupt(acquisition));
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(clients.isActiveFn(idB)).toBe(false);
		expect(released.mock.calls.map(([id]) => id)).toEqual([
			idA,
			idB,
		]);
		expect(eventsB).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(respond, undefined));
		expect(clients.isActiveFn(idB)).toBe(false);
	} finally {
		Effect.runSync(Deferred.succeed(respond, undefined));
		await Effect.runPromise(Scope.close(scope, Exit.void));
		clients.closeFn();
		await server.closeFn();
	}
});
