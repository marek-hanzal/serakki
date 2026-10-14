import { createServer } from "node:http";
import { getRequestListener } from "@hono/node-server";
import { Hono } from "hono";
import { streamSSE, type SSEStreamingApi } from "hono/streaming";
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";

it("uses real SSE generations, rejects late mutation settlement, and cannot send after disposal", async () => {
	const streams: SSEStreamingApi[] = [];
	let releaseResponseFn: (() => void) | undefined;
	const mutationFn = vi.fn();
	const app = new Hono()
		.get("/api/events", (c) =>
			streamSSE(c, async (stream) => {
				streams.push(stream);
				await stream.writeSSE({
					retry: 1,
					data: JSON.stringify({
						type: "connected",
						generation: crypto.randomUUID(),
					}),
				});
				await new Promise<void>((resolveFn) => stream.onAbort(resolveFn));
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
		await vi.waitFor(() => expect(received).toContain("reconnected"));
		releaseResponseFn?.();
		await rejected;
		expect(mutationFn).toHaveBeenCalledOnce();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await expect(
			connection.fetchFn(`${baseUrl}/write`, {
				method: "POST",
			}),
		).rejects.toThrow("connection is closed");
		expect(mutationFn).toHaveBeenCalledOnce();
	} finally {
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
				fetchFn: async () =>
					new Response("Forbidden", {
						status: 403,
					}),
			}).pipe(Scope.provide(scope)),
		);
		await expect(Effect.runPromise(connection.readyFx)).rejects.toBeDefined();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
