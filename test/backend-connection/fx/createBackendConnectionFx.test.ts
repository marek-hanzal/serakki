import { createServer } from "node:http";
import { getRequestListener } from "@hono/node-server";
import { Hono } from "hono";
import { streamSSE, type SSEStreamingApi } from "hono/streaming";
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";

it("uses real SSE generations, rejects late mutation settlement, and cannot send after disposal", async () => {
	const streams: SSEStreamingApi[] = [];
	const generations: string[] = [];
	let releaseReconnectFn = () => {};
	const reconnect = new Promise<void>((resolveFn) => {
		releaseReconnectFn = resolveFn;
	});
	let releaseResponseFn: (() => void) | undefined;
	const mutationFn = vi.fn();
	const openFn = vi.fn();
	const app = new Hono()
		.post("/api/client/open", (c) => {
			openFn();
			return c.json(null);
		})
		.get("/api/events", (c) =>
			streamSSE(c, async (stream) => {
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
			}),
		)
		.get("/api/read", (c) =>
			c.json({
				generation: c.req.header("x-serakki-generation"),
			}),
		)
		.post("/api/write", async (c) => {
			mutationFn();
			await new Promise<void>((resolveFn) => {
				releaseResponseFn = resolveFn;
			});
			return c.json({
				saved: true,
			});
		})
		.post("/api/client/close", (c) => c.json(null));
	const server = createServer(getRequestListener(app.fetch));
	await new Promise<void>((resolveFn) => server.listen(0, "127.0.0.1", resolveFn));
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Missing TCP address");
	const baseUrl = `http://127.0.0.1:${address.port}/api`;
	const scope = Effect.runSync(Scope.make());
	try {
		const connection = await Effect.runPromise(
			createBackendConnectionFx({
				baseUrl,
			}).pipe(Scope.provide(scope)),
		);
		await Effect.runPromise(connection.readyFx);
		expect(openFn).toHaveBeenCalledOnce();
		const received: string[] = [];
		connection.subscribeFn((event) => received.push(event.type));
		await streams[0]?.writeSSE({
			data: "malformed-json",
		});
		const request = connection.fetchFn(`${baseUrl}/write`, {
			method: "POST",
		});
		const rejected = expect(request).rejects.toThrow("connection changed");
		await vi.waitFor(() => expect(mutationFn).toHaveBeenCalledOnce());
		await streams[0]?.close();
		await vi.waitFor(() => expect(received).toContain("disconnected"));
		releaseResponseFn?.();
		await rejected;
		expect(received).not.toContain("reconnected");
		expect(mutationFn).toHaveBeenCalledOnce();
		releaseReconnectFn();
		await vi.waitFor(() => expect(received).toContain("reconnected"));
		expect(openFn).toHaveBeenCalledOnce();
		expect(generations[1]).not.toBe(generations[0]);
		expect(await (await connection.fetchFn(`${baseUrl}/read`)).json()).toEqual({
			generation: generations[1],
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

it("fails readiness for a rejected event stream instead of pretending to connect", async () => {
	const scope = Effect.runSync(Scope.make());
	try {
		const connection = await Effect.runPromise(
			createBackendConnectionFx({
				baseUrl: "https://data.serakki.test/api",
				fetchFn: async (input) =>
					String(input).endsWith("/client/open")
						? Response.json(null)
						: new Response("Forbidden", {
								status: 403,
							}),
			}).pipe(Scope.provide(scope)),
		);
		await expect(Effect.runPromise(connection.readyFx)).rejects.toBeDefined();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it.each([
	"event",
	"response",
] as const)(
	"terminally stops a replaced session from %s without reconnecting or reclaiming",
	async (replacement) => {
		let stream: SSEStreamingApi | undefined;
		const openFn = vi.fn();
		const eventFn = vi.fn();
		const writeFn = vi.fn();
		const closeFn = vi.fn();
		const app = new Hono()
			.post("/api/client/open", (c) => {
				openFn();
				return c.json(null);
			})
			.get("/api/events", (c) => {
				eventFn();
				return streamSSE(c, async (source) => {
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
			})
			.get("/api/replaced", (c) =>
				c.json(
					{
						error: "This application session was replaced.",
					},
					410,
				),
			)
			.post("/api/write", (c) => {
				writeFn();
				return c.json(null);
			})
			.post("/api/client/close", (c) => {
				closeFn();
				return c.json(null);
			});
		const server = createServer(getRequestListener(app.fetch));
		await new Promise<void>((resolveFn) => server.listen(0, "127.0.0.1", resolveFn));
		const address = server.address();
		if (address === null || typeof address === "string") throw new Error("Missing TCP address");
		const baseUrl = `http://127.0.0.1:${address.port}/api`;
		const scope = Effect.runSync(Scope.make());
		try {
			const connection = await Effect.runPromise(
				createBackendConnectionFx({
					baseUrl,
				}).pipe(Scope.provide(scope)),
			);
			await Effect.runPromise(connection.readyFx);
			const received: string[] = [];
			connection.subscribeFn((event) => received.push(event.type));
			if (replacement === "event")
				await stream?.writeSSE({
					data: JSON.stringify({
						type: "session-replaced",
					}),
				});
			else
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
			connection.subscribeFn(late);
			expect(late).toHaveBeenCalledExactlyOnceWith({
				type: "session-replaced",
			});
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
