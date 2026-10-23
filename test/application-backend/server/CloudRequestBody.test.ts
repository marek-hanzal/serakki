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
vi.mock("@tanstack/react-start/server", () => ({
	createStartHandler: () => boundary.decodeFn,
	defaultStreamHandler: vi.fn(),
}));
import app from "~/server";

const fetchFn = (request: Parameters<typeof app.fetch>[0]) =>
	app.fetch(request, {
		context: {
			serverHost: boundary.local
				? {
						type: "local",
						local: undefined,
					}
				: undefined,
		},
	});

beforeEach(() => {
	boundary.local = false;
	boundary.decodeFn.mockReset();
	boundary.decodeFn.mockImplementation(async (request: Request) =>
		Response.json({
			body: await request.text(),
		}),
	);
});

it("enforces the cloud body budget before Start while preserving native import admission", async () => {
	const pullFn = vi.fn();
	const oversizedOptions = {
		method: "POST",
		headers: {
			"Content-Length": String(17 * 1_024 * 1_024),
		},
		body: new ReadableStream(
			{
				pull: pullFn,
			},
			{
				highWaterMark: 0,
			},
		),
		duplex: "half",
	};
	const oversized = new Request("https://app.example.test/api/my/files", oversizedOptions);
	expect((await fetchFn(oversized)).status).toBe(413);
	expect(pullFn).not.toHaveBeenCalled();
	expect(boundary.decodeFn).not.toHaveBeenCalled();
	const metadata = new Request("https://app.example.test/api/my/files", {
		method: "POST",
		body: "{}",
	});
	expect(await (await fetchFn(metadata)).json()).toEqual({
		body: "{}",
	});
	boundary.local = true;
	const native = new Request("http://127.0.0.1/api/studio/import", {
		method: "POST",
		headers: {
			"Content-Length": String(17 * 1_024 * 1_024),
		},
		body: "native import",
	});
	expect(await (await fetchFn(native)).json()).toEqual({
		body: "native import",
	});
	expect(boundary.decodeFn).toHaveBeenCalledTimes(2);
	expect(boundary.decodeFn.mock.calls[1]?.[0]).toBe(native);
});

it("preserves chunked metadata and early-response lifetimes through the actual srvx Node adapter", async () => {
	const server = createServer(async (request, response) => {
		const result = await fetchFn(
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
	expect((await fetchFn(request)).status).toBe(413);
});
