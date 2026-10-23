import { once } from "node:events";
import { createServer, request as createHttpRequestFn } from "node:http";
import { NodeRequest } from "srvx/node";
import type { ServerRequest } from "srvx";
import { beforeEach, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
	local: false,
	handleFn: vi.fn(),
}));
vi.mock("@tanstack/react-start/server", () => ({
	createStartHandler: () => boundary.handleFn,
	defaultStreamHandler: vi.fn(),
}));
import app from "~/server";

// The packaged entry forwards request metadata without Start host options.
const fetchFn = (request: ServerRequest) => {
	request.context = {
		serverHost: boundary.local
			? {
					type: "local",
					local: undefined,
				}
			: undefined,
	};
	return app.fetch(request, {
		context: undefined,
	});
};

const listenFn = async () => {
	const server = createServer(async (request, response) => {
		try {
			const result = await fetchFn(
				new NodeRequest({
					req: request,
					res: response,
				}),
			);
			response.writeHead(result.status);
			response.end(await result.text());
		} catch {
			response.writeHead(500);
			response.end();
		}
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Missing test listener.");
	return {
		origin: `http://127.0.0.1:${address.port}`,
		closeFn: async () => {
			server.closeAllConnections();
			await new Promise<void>((resolve, reject) =>
				server.close((error) => (error ? reject(error) : resolve())),
			);
		},
	};
};

beforeEach(() => {
	boundary.handleFn.mockReset();
});

it.each([
	false,
	true,
])("rejects TRACE before srvx attempts the Fetch conversion (desktop=%s)", async (local) => {
	boundary.local = local;
	const listener = await listenFn();
	try {
		const status = await new Promise<number | undefined>((resolve, reject) => {
			const request = createHttpRequestFn(
				listener.origin,
				{
					method: "TRACE",
				},
				(response) => {
					response.resume();
					response.once("end", () => resolve(response.statusCode));
				},
			);
			request.on("error", reject);
			request.end();
		});
		expect(status).toBe(405);
		expect(boundary.handleFn).not.toHaveBeenCalled();
	} finally {
		await listener.closeFn();
	}
});

it.each([
	false,
	true,
])(
	"allows SDK Request copies of real srvx GET, HEAD and POST input (desktop=%s)",
	async (local) => {
		boundary.local = local;
		const observed: {
			method: string;
			url: string;
			cookie: string | null;
			body: string;
		}[] = [];
		boundary.handleFn.mockImplementation(async (request: Request, options) => {
			expect(options?.context?.serverHost?.type).toBe(local ? "local" : "cloud");
			// instanceof Request also accepts the incompatible NodeRequest prototype.
			const copied = new Request(request);
			observed.push({
				method: copied.method,
				url: copied.url,
				cookie: copied.headers.get("cookie"),
				body: await copied.text(),
			});
			return new Response(null, {
				status: 204,
			});
		});
		const listener = await listenFn();
		try {
			for (const method of [
				"GET",
				"HEAD",
				"POST",
			]) {
				const url = `${listener.origin}/api/example?value=synthetic`;
				const response = await fetch(url, {
					method,
					headers: {
						Cookie: "session=synthetic",
					},
					body: method === "POST" ? "metadata" : undefined,
				});
				expect(response.status).toBe(204);
				expect(observed.at(-1)).toEqual({
					method,
					url,
					cookie: "session=synthetic",
					body: method === "POST" ? "metadata" : "",
				});
			}
		} finally {
			await listener.closeFn();
		}
	},
);

it.each([
	false,
	true,
])(
	"forwards an actual srvx connection abort through the normalized Request (desktop=%s)",
	async (local) => {
		boundary.local = local;
		const accepted = Promise.withResolvers<void>();
		const aborted = Promise.withResolvers<boolean>();
		boundary.handleFn.mockImplementation(async (request: Request) => {
			const copied = new Request(request);
			accepted.resolve();
			await new Promise<void>((resolve) => {
				copied.signal.addEventListener("abort", () => resolve(), {
					once: true,
				});
			});
			aborted.resolve(request.signal.aborted);
			return new Response(null, {
				status: 204,
			});
		});
		const listener = await listenFn();
		const request = createHttpRequestFn(`${listener.origin}/api/example`);
		request.on("error", () => {});
		try {
			request.end();
			await accepted.promise;
			request.destroy();
			expect(await aborted.promise).toBe(true);
		} finally {
			request.destroy();
			await listener.closeFn();
		}
	},
);
