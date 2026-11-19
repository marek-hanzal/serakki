import {
	createServer,
	request as httpRequest,
	type IncomingMessage,
	type RequestListener,
	type RequestOptions,
} from "node:http";
import { once } from "node:events";
import { Effect, Exit } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { downloadStudioArtworkFileFx } from "~studio/resource-authoring/fx/downloadStudioArtworkFileFx";

const { requestMock } = vi.hoisted(() => ({
	requestMock: vi.fn(),
}));
vi.mock("node:https", () => ({
	request: requestMock,
}));

afterEach(() => requestMock.mockReset());

/** The policy still sees public HTTPS; only its transport is redirected to a real loopback stream. */
const withDownloadServerFn = async (
	handlerFn: RequestListener,
	checkFn: (responses: IncomingMessage[]) => Promise<void>,
) => {
	const responses: IncomingMessage[] = [];
	const server = createServer(handlerFn);
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (address === null || typeof address === "string")
		throw new Error("Expected an ephemeral TCP address.");
	const port = address.port;
	requestMock.mockImplementation(
		(url: URL, options: RequestOptions, onResponseFn: (response: IncomingMessage) => void) =>
			httpRequest(
				{
					hostname: "127.0.0.1",
					port,
					path: url.pathname,
					method: options.method,
					signal: options.signal,
					timeout: options.timeout,
					agent: false,
				},
				(response) => {
					responses.push(response);
					onResponseFn(response);
				},
			),
	);
	try {
		await checkFn(responses);
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolveFn, rejectFn) =>
			server.close((error) => (error ? rejectFn(error) : resolveFn())),
		);
	}
};

it("closes each unused redirect body before returning the final file", async () => {
	const png = Buffer.from("bounded final PNG");
	await withDownloadServerFn(
		(request, response) => {
			if (request.url === "/final") {
				response.end(png);
				return;
			}
			response.writeHead(302, {
				location: "https://20.209.105.193/final",
			});
			response.write("body that must not be drained");
		},
		async (responses) => {
			expect(
				await Effect.runPromise(
					downloadStudioArtworkFileFx("https://20.209.105.193/redirect"),
				),
			).toEqual(png);
			expect(responses).toHaveLength(2);
			expect(responses.every((response) => response.destroyed)).toBe(true);
		},
	);
});

it.each([
	{
		status: 500,
		location: undefined,
		message: "HTTP 500",
		requests: 1,
	},
	{
		status: 302,
		location: undefined,
		message: "redirect has no location",
		requests: 1,
	},
	{
		status: 302,
		location: "https://127.0.0.1/private",
		message: "host is not public",
		requests: 1,
	},
	{
		status: 302,
		location: "https://20.209.105.193/loop",
		message: "redirected too many times",
		requests: 4,
	},
])("closes rejected response bodies: $message", async ({ status, location, message, requests }) => {
	await withDownloadServerFn(
		(_request, response) => {
			response.writeHead(
				status,
				location === undefined
					? {}
					: {
							location,
						},
			);
			response.write("body deliberately left unfinished");
		},
		async (responses) => {
			await expect(
				Effect.runPromise(downloadStudioArtworkFileFx("https://20.209.105.193/start")),
			).rejects.toThrow(message);
			expect(responses).toHaveLength(requests);
			expect(responses.every((response) => response.destroyed)).toBe(true);
		},
	);
});

it("interrupting a pending successful body releases its stream instead of keeping an import alive", async () => {
	await withDownloadServerFn(
		(_request, response) => {
			response.writeHead(200);
			response.write("partial PNG");
		},
		async (responses) => {
			const abort = new AbortController();
			const result = Effect.runPromiseExit(
				downloadStudioArtworkFileFx("https://20.209.105.193/pending"),
				{
					signal: abort.signal,
				},
			);
			await expect.poll(() => responses.length).toBe(1);
			abort.abort();
			expect(Exit.isFailure(await result)).toBe(true);
			await expect.poll(() => responses[0]?.destroyed).toBe(true);
		},
	);
});
