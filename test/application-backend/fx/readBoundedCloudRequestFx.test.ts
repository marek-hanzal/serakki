import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { readBoundedCloudRequestFx } from "~/application-backend/fx/readBoundedCloudRequestFx";

it("rejects a declared oversized body before pulling bytes for Start decoding", async () => {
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
			"Content-Length": "100",
		},
		body,
		duplex: "half",
	};
	const request = new Request("https://app.example.test/_server/save", options);
	const result = await Effect.runPromise(
		readBoundedCloudRequestFx({
			request,
			maxBytes: 16,
		}).pipe(Effect.result),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "limit",
		},
	});
	expect(pullFn).not.toHaveBeenCalled();
	expect(cancelFn).toHaveBeenCalledOnce();
});

it("bounds chunked or dishonest-length input and cancels the stream before decoding", async () => {
	const cancelFn = vi.fn();
	let chunks = 0;
	const body = new ReadableStream<Uint8Array>(
		{
			pull(controller) {
				chunks += 1;
				controller.enqueue(new Uint8Array(8));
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
	const request = new Request("https://app.example.test/_server/save", options);
	const result = await Effect.runPromise(
		readBoundedCloudRequestFx({
			request,
			maxBytes: 16,
		}).pipe(Effect.result),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "limit",
		},
	});
	expect(chunks).toBe(3);
	expect(cancelFn).toHaveBeenCalledOnce();
});

it("preserves admitted multipart framing and request identity for native Start decoding", async () => {
	const form = new FormData();
	form.append(
		"resource",
		new Blob([
			new Uint8Array([
				1,
				2,
				3,
			]),
		]),
		"resource.avif",
	);
	const request = new Request("https://app.example.test/_server/import", {
		method: "POST",
		headers: {
			Cookie: "session=synthetic",
			Origin: "https://app.example.test",
		},
		body: form,
	});
	const admitted = await Effect.runPromise(
		readBoundedCloudRequestFx({
			request,
			maxBytes: 4_096,
		}),
	);
	expect(admitted.url).toBe(request.url);
	expect(admitted.headers.get("cookie")).toBe("session=synthetic");
	expect(admitted.headers.get("origin")).toBe("https://app.example.test");
	const resource = (await admitted.formData()).get("resource");
	expect(resource).toBeInstanceOf(Blob);
	if (!(resource instanceof Blob)) throw new Error("Expected admitted multipart resource.");
	expect(new Uint8Array(await resource.arrayBuffer())).toEqual(
		new Uint8Array([
			1,
			2,
			3,
		]),
	);
});
