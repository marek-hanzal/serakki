import { Effect } from "effect";
import { createServer, request as createHttpRequestFn } from "node:http";
import { once } from "node:events";
import { NodeRequest } from "srvx/node";
import { withBoundedCloudRequestFx } from "~/application-backend/fx/withBoundedCloudRequestFx";
import { RequestBodyError } from "~/application-backend/error/RequestBodyError";
import { beforeEach, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
	local: false,
	decodeFn: vi.fn(),
}));
vi.mock("~/application-backend/fx/readLocalBackendFx", () => ({
	readLocalBackendFx: Effect.sync(() => (boundary.local ? {} : undefined)),
}));
vi.mock("@tanstack/react-start/server", () => ({
	createStartHandler: () => boundary.decodeFn,
	defaultStreamHandler: vi.fn(),
}));
import app from "~/server";

beforeEach(() => {
	boundary.local = false;
	boundary.decodeFn.mockReset();
	boundary.decodeFn.mockImplementation(async (request: Request) =>
		Response.json({
			body: await request.text(),
		}),
	);
});

it("rejects a declared 17MiB cloud body before pulling or invoking the Start decoder", async () => {
	const pullFn = vi.fn();
	const cancelFn = vi.fn();
	const body = new ReadableStream<Uint8Array>(
		{
			pull: pullFn,
			cancel: cancelFn,
		},
		{
			highWaterMark: 0,
		},
	);
	const options = {
		method: "POST",
		headers: {
			"Content-Length": String(17 * 1_024 * 1_024),
		},
		body,
		duplex: "half",
	};
	const request = new Request("https://app.example.test/api/my/files", options);
	const response = await app.fetch(request);
	expect(response.status).toBe(413);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	expect(pullFn).not.toHaveBeenCalled();
	expect(cancelFn).toHaveBeenCalledOnce();
	expect(boundary.decodeFn).not.toHaveBeenCalled();
});

it("rejects actual cloud bytes above 16MiB with a dishonest length and cancels during decoding", async () => {
	let pulls = 0;
	const cancelFn = vi.fn();
	const body = new ReadableStream<Uint8Array>(
		{
			pull(controller) {
				pulls += 1;
				controller.enqueue(new Uint8Array(8 * 1_024 * 1_024));
			},
			cancel: cancelFn,
		},
		{
			highWaterMark: 0,
		},
	);
	const options = {
		method: "POST",
		headers: {
			"Content-Length": "1",
		},
		body,
		duplex: "half",
	};
	const response = await app.fetch(new Request("https://app.example.test/api/my/files", options));
	expect(response.status).toBe(413);
	expect(pulls).toBe(3);
	expect(cancelFn).toHaveBeenCalledOnce();
	expect(boundary.decodeFn).toHaveBeenCalledOnce();
});

it("passes normal cloud metadata and preserves the native host's independent import admission", async () => {
	const metadata = new Request("https://app.example.test/api/my/files", {
		method: "POST",
		body: "{}",
	});
	expect(await (await app.fetch(metadata)).json()).toEqual({
		body: "{}",
	});
	boundary.local = true;
	const native = new Request("http://127.0.0.1/api/editor/import", {
		method: "POST",
		headers: {
			"Content-Length": String(17 * 1_024 * 1_024),
		},
		body: "native import",
	});
	expect(await (await app.fetch(native)).json()).toEqual({
		body: "native import",
	});
	expect(boundary.decodeFn).toHaveBeenCalledTimes(2);
	expect(boundary.decodeFn.mock.calls[1]?.[0]).toBe(native);
});

it("ignores a forged method header without losing request identity or cancellation in either host", async () => {
	const controller = new AbortController();
	const request = new Request("https://app.example.test/api/my/files?path=game/saves/one", {
		headers: {
			Cookie: "session=synthetic",
			"X-Serakki-Method": "HEAD",
		},
		signal: controller.signal,
	});
	await app.fetch(request);
	const incoming = boundary.decodeFn.mock.calls[0]?.[0];
	expect(incoming).toBe(request);
	expect(incoming.method).toBe("GET");
	expect(incoming.url).toBe(request.url);
	expect(incoming.headers.get("cookie")).toBe("session=synthetic");
	expect(request.method).toBe("GET");
	controller.abort();
	expect(incoming.signal.aborted).toBe(true);
	boundary.local = true;
	await app.fetch(request);
	expect(boundary.decodeFn.mock.calls[1]?.[0]).toBe(request);
});

it("finishes cloud timing at Response creation without draining a streaming body", async () => {
	const output = vi.spyOn(console, "log").mockImplementation(() => {});
	try {
		const pullFn = vi.fn();
		const body = new ReadableStream<Uint8Array>(
			{
				pull: pullFn,
			},
			{
				highWaterMark: 0,
			},
		);
		const response = new Response(body);
		boundary.decodeFn.mockResolvedValue(response);
		expect(await app.fetch(new Request("https://app.example.test/api/health"))).toBe(response);
		expect(pullFn).not.toHaveBeenCalled();
		expect(response.bodyUsed).toBe(false);
		expect(output).toHaveBeenCalledOnce();
		await body.cancel();
	} finally {
		output.mockRestore();
	}
});

it("preserves chunked metadata and early-response lifetimes through the actual srvx Node adapter", async () => {
	const server = createServer(async (request, response) => {
		const result = await app.fetch(
			new NodeRequest({
				req: request,
				res: response,
			}),
		);
		response.writeHead(result.status);
		response.end(await result.text());
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	try {
		const address = server.address();
		if (address === null || typeof address === "string")
			throw new Error("Missing test listener.");
		boundary.decodeFn.mockResolvedValueOnce(
			new Response(null, {
				status: 401,
			}),
		);
		const rejected = await new Promise<number | undefined>((resolve, reject) => {
			const incoming = createHttpRequestFn(
				`http://127.0.0.1:${address.port}/_server/reject`,
				{
					method: "POST",
				},
				(response) => {
					response.resume();
					response.once("end", () => resolve(response.statusCode));
				},
			);
			incoming.on("error", reject);
			incoming.write("first chunk");
			setTimeout(() => incoming.end("last chunk"), 30);
		});
		expect(rejected).toBe(401);
		const metadata = JSON.stringify({
			email: "player@example.test",
			terms: true,
		});
		const options = {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			duplex: "half",
			body: new ReadableStream({
				start(controller) {
					controller.enqueue(new TextEncoder().encode(metadata));
					controller.close();
				},
			}),
		};
		const response = await fetch(`http://127.0.0.1:${address.port}/_server/register`, options);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			body: metadata,
		});
		expect(boundary.decodeFn.mock.calls[1]?.[0].headers.has("content-length")).toBe(false);
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve, reject) =>
			server.close((error) => (error ? reject(error) : resolve())),
		);
	}
});

it("preserves a narrower route's 413 when its limiter cancels the outer body stream", async () => {
	boundary.decodeFn.mockImplementation(async (request: Request) => {
		const result = await Effect.runPromise(
			withBoundedCloudRequestFx({
				request,
				maxBytes: 8,
				handleRequestFn: (incoming) => incoming.json(),
			}).pipe(Effect.result),
		);
		return new Response(null, {
			status:
				result._tag === "Failure" &&
				result.failure instanceof RequestBodyError &&
				result.failure.reason === "limit"
					? 413
					: 200,
		});
	});
	const request = new Request("https://app.example.test/api/my/files", {
		method: "POST",
		body: JSON.stringify({
			metadata: "bigger than the route limit",
		}),
	});
	expect((await app.fetch(request)).status).toBe(413);
});
