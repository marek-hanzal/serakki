// long-file: 272 lines; createBackendConnectionFx scenarios over one real node HTTP server per case: SSE reconnect, replaced-session stop and post-disposal body rejection.
import { setClientTestBaseUrlFn } from "./createBackendConnectionFx.test/mockClientServerFunctions";
import {
	createSseResponseFn,
	type TestSseStream,
} from "./createBackendConnectionFx.test/createSseResponseFn";
import { createServer, type RequestListener } from "node:http";
import { toNodeHandler } from "srvx/node";
import { Effect, Exit, Scope } from "effect";
import { expect, it, onTestFinished, vi } from "vitest";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";

it("keeps finite requests usable across SSE reconnect and rejects disposed requests", async () => {
	const streams: TestSseStream[] = [];
	const generations: string[] = [];
	let releaseReconnectFn = () => {};
	const reconnect = new Promise<void>((resolveFn) => {
		releaseReconnectFn = resolveFn;
	});
	let releaseResponseFn: (() => void) | undefined;
	const mutationFn = vi.fn();
	const openFn = vi.fn();
	const app = {
		fetch: async (request: Request): Promise<Response> => {
			const path = new URL(request.url).pathname;
			if (path === "/api/client/open") {
				openFn();
				return Response.json(null);
			}
			if (path === "/api/events")
				return createSseResponseFn(request, async (stream) => {
					streams.push(stream);
					if (streams.length > 1) await reconnect;
					const generation = crypto.randomUUID();
					generations.push(generation);
					await stream.writeSSE({
						retry: 1,
						data: JSON.stringify({
							type: "connected",
							generation,
						}),
					});
					await new Promise<void>((resolveFn) => stream.onAbort(resolveFn));
				});
			if (path === "/api/write") {
				mutationFn();
				await new Promise<void>((resolveFn) => {
					releaseResponseFn = resolveFn;
				});
				return Response.json({
					saved: true,
				});
			}
			return Response.json(null);
		},
	};
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: srvx exposes an HTTP1/HTTP2 handler union; this fixture creates only node:http HTTP1 requests and responses.
	const server = createServer(toNodeHandler(app.fetch) as RequestListener);
	await new Promise<void>((resolveFn) => server.listen(0, "127.0.0.1", resolveFn));
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Missing TCP address");
	const baseUrl = `http://127.0.0.1:${address.port}/api`;
	setClientTestBaseUrlFn(baseUrl);
	const scope = Effect.runSync(Scope.make());
	try {
		const connection = await Effect.runPromise(
			createBackendConnectionFx({
				bindClientFn: async () => {},
				baseUrl,
			}).pipe(Scope.provide(scope)),
		);
		await Effect.runPromise(connection.readyFx);
		await vi.waitFor(() => expect(generations).toHaveLength(1));
		expect(openFn).toHaveBeenCalledOnce();
		await streams[0]?.close();
		const finite = connection.fetchFn(`${baseUrl}/write`, {
			method: "POST",
		});
		await vi.waitFor(() => expect(mutationFn).toHaveBeenCalledOnce());
		releaseReconnectFn();
		await vi.waitFor(() => expect(generations).toHaveLength(2));
		expect(openFn).toHaveBeenCalledOnce();
		expect(generations[1]).not.toBe(generations[0]);
		releaseResponseFn?.();
		expect(await (await finite).json()).toEqual({
			saved: true,
		});
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await expect(
			connection.fetchFn(`${baseUrl}/write`, {
				method: "POST",
			}),
		).rejects.toThrow("connection is closed");
		expect(mutationFn).toHaveBeenCalledOnce();
	} finally {
		releaseReconnectFn();
		releaseResponseFn?.();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		server.closeAllConnections();
		await new Promise<void>((resolveFn) => server.close(() => resolveFn()));
	}
});

it.each([
	"event",
	"response",
] as const)(
	"terminally stops a replaced session from %s without reconnecting or reclaiming",
	async (replacement) => {
		let stream: TestSseStream | undefined;
		const openFn = vi.fn();
		const eventFn = vi.fn();
		const writeFn = vi.fn();
		const closeFn = vi.fn();
		const app = {
			fetch: async (request: Request): Promise<Response> => {
				const path = new URL(request.url).pathname;
				if (path === "/api/client/open") {
					openFn();
					return Response.json(null);
				}
				if (path === "/api/events") {
					eventFn();
					return createSseResponseFn(request, async (source) => {
						stream = source;
						await source.writeSSE({
							retry: 1,
							data: JSON.stringify({
								type: "connected",
								generation: crypto.randomUUID(),
							}),
						});
						await new Promise<void>((resolveFn) => source.onAbort(resolveFn));
					});
				}
				if (path === "/api/replaced")
					return Response.json(
						{
							error: "This application session was replaced.",
						},
						{
							status: 410,
						},
					);
				if (path === "/api/write") {
					writeFn();
					return Response.json(null);
				}
				if (path === "/api/client/close") {
					closeFn();
					return Response.json(null);
				}
				return new Response(null, {
					status: 404,
				});
			},
		};
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: srvx exposes an HTTP1/HTTP2 handler union; this fixture creates only node:http HTTP1 requests and responses.
		const server = createServer(toNodeHandler(app.fetch) as RequestListener);
		await new Promise<void>((resolveFn) => server.listen(0, "127.0.0.1", resolveFn));
		const address = server.address();
		if (address === null || typeof address === "string") throw new Error("Missing TCP address");
		const baseUrl = `http://127.0.0.1:${address.port}/api`;
		setClientTestBaseUrlFn(baseUrl);
		const scope = Effect.runSync(Scope.make());
		try {
			const connection = await Effect.runPromise(
				createBackendConnectionFx({
					bindClientFn: async () => {},
					baseUrl,
				}).pipe(Scope.provide(scope)),
			);
			await Effect.runPromise(connection.readyFx);
			await vi.waitFor(() => expect(stream).toBeDefined());
			const received: string[] = [];
			connection.subscribeSessionReplacedFn(() => received.push("session-replaced"));
			if (replacement === "event") {
				await stream?.writeSSE({
					data: JSON.stringify({
						type: "session-replaced",
					}),
				});
			} else
				await expect(connection.fetchFn(`${baseUrl}/replaced`)).rejects.toThrow(
					"session was replaced",
				);
			await vi.waitFor(() =>
				expect(received).toEqual([
					"session-replaced",
				]),
			);
			await expect(Effect.runPromise(connection.readyFx)).rejects.toThrow(
				"session was replaced",
			);
			const late = vi.fn();
			connection.subscribeSessionReplacedFn(late);
			expect(late).toHaveBeenCalledExactlyOnceWith();
			await expect(
				connection.fetchFn(`${baseUrl}/write`, {
					method: "POST",
				}),
			).rejects.toThrow("connection is closed");
			await new Promise<void>((resolveFn) => setTimeout(resolveFn, 30));
			expect(openFn).toHaveBeenCalledOnce();
			expect(eventFn).toHaveBeenCalledOnce();
			expect(writeFn).not.toHaveBeenCalled();
			await Effect.runPromise(Scope.close(scope, Exit.void));
			expect(closeFn).not.toHaveBeenCalled();
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
			server.closeAllConnections();
			await new Promise<void>((resolveFn) => server.close(() => resolveFn()));
		}
	},
);

it("rejects a finite response body that completes after scope disposal before an event stream becomes ready", async () => {
	setClientTestBaseUrlFn("https://data.serakki.test/api");
	const scope = Effect.runSync(Scope.make());
	let finishFn = () => {};
	let readingFn = () => {};
	const reading = new Promise<void>((resolveFn) => {
		readingFn = resolveFn;
	});
	const requests: string[] = [];
	const fetchFn = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		requests.push(String(input));
		if (!String(input).endsWith("/held")) return Response.json(null);
		return new Response(
			new ReadableStream<Uint8Array>({
				start(controller) {
					finishFn = () => {
						finishFn = () => {};
						controller.enqueue(new TextEncoder().encode("late"));
						controller.close();
					};
				},
				pull() {
					readingFn();
				},
			}),
		);
	});
	onTestFinished(async () => {
		try {
			await Effect.runPromise(Scope.close(scope, Exit.void));
		} finally {
			fetchFn.mockRestore();
			finishFn();
		}
	});
	const connection = await Effect.runPromise(
		createBackendConnectionFx({
			bindClientFn: async () => {},
			baseUrl: "https://data.serakki.test/api",
		}).pipe(Scope.provide(scope)),
	);
	await Effect.runPromise(connection.readyFx);

	const pending = connection.fetchFn(`${connection.baseUrl}/held`);
	const rejected = expect(pending).rejects.toThrow("connection changed");
	await reading;
	await Effect.runPromise(Scope.close(scope, Exit.void));
	finishFn();
	await rejected;
	expect(requests).toEqual([
		`${connection.baseUrl}/client/open`,
		`${connection.baseUrl}/events`,
		`${connection.baseUrl}/held`,
		`${connection.baseUrl}/client/close`,
	]);
});
