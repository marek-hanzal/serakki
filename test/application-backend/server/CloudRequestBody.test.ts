import { Effect } from "effect";
import { beforeEach, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
	local: false,
	decodeFn: vi.fn(),
}));
vi.mock("~/application-backend/layer/LocalLayer", () => ({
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

it("rejects actual cloud bytes above 16MiB with a dishonest length and cancels before decoding", async () => {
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
	expect(boundary.decodeFn).not.toHaveBeenCalled();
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
