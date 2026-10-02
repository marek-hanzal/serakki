import {
	createServer,
	request as httpRequest,
	type IncomingMessage,
	type RequestListener,
	type RequestOptions,
} from "node:http";
import { once } from "node:events";
import { Effect, Exit } from "effect";
import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { afterEach, expect, it, vi } from "vitest";

import { downloadEditorArtworkFileFx } from "~/resource-authoring/fx/downloadEditorArtworkFileFx";

const { requestMock } = vi.hoisted(() => ({
	requestMock: vi.fn(),
}));
vi.mock("node:https", () => ({
	request: requestMock,
}));

afterEach(() => requestMock.mockReset());

it("allows the public IPv4 address returned by the ChatGPT file host", async () => {
	requestMock.mockImplementation(() => {
		throw new Error("HTTPS request reached");
	});
	await expect(
		Effect.runPromise(downloadEditorArtworkFileFx("https://20.209.105.193/artwork.png")),
	).rejects.toThrow("HTTPS request reached");
	expect(requestMock).toHaveBeenCalledOnce();
	const options: unknown = requestMock.mock.calls[0]?.[1];
	if (options === null || typeof options !== "object")
		throw new Error("Expected HTTPS request options.");
	const lookup: unknown = Reflect.get(options, "lookup");
	if (typeof lookup !== "function") throw new Error("Expected DNS lookup callback.");
	lookup(
		"oaisdmntprnortheu.blob.core.windows.net",
		{
			all: true,
		},
		(error: Error | null, addresses: unknown) => {
			expect(error).toBeNull();
			expect(addresses).toEqual([
				{
					address: "20.209.105.193",
					family: 4,
				},
			]);
		},
	);
	lookup(
		"oaisdmntprnortheu.blob.core.windows.net",
		{},
		(error: Error | null, address: unknown, family?: number) => {
			expect(error).toBeNull();
			expect(address).toBe("20.209.105.193");
			expect(family).toBe(4);
		},
	);
});

it("still rejects loopback and IPv4-mapped IPv6 before an HTTPS request", async () => {
	await expect(
		Effect.runPromise(downloadEditorArtworkFileFx("https://127.0.0.1/artwork.png")),
	).rejects.toThrow("Artwork download host is not public");
	await expect(
		Effect.runPromise(
			downloadEditorArtworkFileFx("https://[::ffff:20.209.105.193]/artwork.png"),
		),
	).rejects.toThrow("Artwork download host is not public");
	expect(requestMock).not.toHaveBeenCalled();
});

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
			// Repeating must not accumulate a live body per successful import.
			for (let attempt = 0; attempt < 3; attempt++) {
				expect(
					await Effect.runPromise(
						downloadEditorArtworkFileFx("https://20.209.105.193/redirect"),
					),
				).toEqual(png);
				expect(responses).toHaveLength((attempt + 1) * 2);
				expect(responses.every((response) => response.destroyed)).toBe(true);
			}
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
				Effect.runPromise(downloadEditorArtworkFileFx("https://20.209.105.193/start")),
			).rejects.toThrow(message);
			expect(responses).toHaveLength(requests);
			expect(responses.every((response) => response.destroyed)).toBe(true);
		},
	);
});

it.each([
	true,
	false,
])("closes an oversized successful body (declared size: %s)", async (declared) => {
	await withDownloadServerFn(
		(_request, response) => {
			response.writeHead(
				200,
				declared
					? {
							"content-length": VisualResourceLimits.maxBytes + 1,
						}
					: {},
			);
			response.write(
				declared ? "too large" : Buffer.alloc(VisualResourceLimits.maxBytes + 1),
			);
		},
		async (responses) => {
			await expect(
				Effect.runPromise(downloadEditorArtworkFileFx("https://20.209.105.193/large")),
			).rejects.toThrow("visual byte limit");
			expect(responses[0]?.destroyed).toBe(true);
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
				downloadEditorArtworkFileFx("https://20.209.105.193/pending"),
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
