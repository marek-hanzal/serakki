// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createFixtureFn } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.test/fixture";

it("sends file bytes only to the exact signed S3 object without application headers or cookies", async () => {
	const bytes = new Uint8Array([
		0,
		1,
		255,
	]);
	const dataFetchFn = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(String(input));
		expect(url.origin).toBe("https://de-s3.storage.example.test");
		expect(url.pathname).toBe("/user-files/alice/editor/projects/a/artwork/icon.avif");
		expect(url.searchParams.get("X-Amz-Expires")).toBe(init?.method === "PUT" ? "1800" : "300");
		expect(url.searchParams.has("X-Amz-Signature")).toBe(true);
		expect(url.searchParams.has("x-amz-checksum-crc32")).toBe(false);
		expect(init?.credentials).toBe("omit");
		expect(new Headers(init?.headers).has("x-serakki-client")).toBe(false);
		expect(new Headers(init?.headers).has("cookie")).toBe(false);
		if (init?.method === "PUT") {
			expect(new Uint8Array(await new Response(init.body).arrayBuffer())).toEqual(bytes);
			expect(new Headers(init.headers).get("content-type")).toBe("image/avif");
			expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe(
				"content-length;content-type;host",
			);
			return new Response(null);
		}
		if (init?.method === "HEAD")
			return new Response(null, {
				headers: {
					"Content-Length": "3",
					"Last-Modified": "Thu, 15 Oct 2026 10:00:00 GMT",
					ETag: '"asset-v2"',
				},
			});
		if (init?.method === "DELETE")
			return new Response(null, {
				status: 204,
			});
		return new Response(bytes);
	});
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	const path = "editor/projects/a/artwork/icon.avif";
	await Effect.runPromise(fileSystem.writeFx(path, bytes, "image/avif"));
	expect(await Effect.runPromise(fileSystem.readFx(path))).toEqual(bytes);
	expect(await Effect.runPromise(fileSystem.statFx(path))).toEqual({
		size: 3,
		modifiedAtMs: Date.parse("2026-10-15T10:00:00Z"),
		etag: '"asset-v2"',
	});
	await Effect.runPromise(fileSystem.removeFx(path));
	const url = await Effect.runPromise(fileSystem.urlFx(path, "v2"));
	expect(url).toMatchObject({
		key: JSON.stringify([
			"alice",
			path,
			"v2",
		]),
	});
	expect(dataFetchFn).toHaveBeenCalledTimes(4);
	expect(signingFetchFn.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
		[
			{
				action: "write",
				size: 3,
				path,
				contentType: "image/avif",
			},
			{
				action: "write",
				path: "editor/projects/a/project.json",
				contentType: "application/json",
			},
		],
		{
			action: "read",
			path,
		},
		{
			action: "stat",
			path,
		},
		{
			action: "remove",
			path,
		},
	]);
});

it("reads paginated S3 inventory directly and retains relative desktop paths and replacement identities", async () => {
	const dataFetchFn = vi.fn<typeof fetch>(async (input) => {
		const url = new URL(String(input));
		expect(url.searchParams.get("list-type")).toBe("2");
		expect(url.searchParams.get("prefix")).toBe("alice/editor/projects/");
		return new Response(
			url.searchParams.has("continuation-token")
				? `<ListBucketResult><Contents><Key>alice/editor/projects/a/game.json</Key><Size>7</Size><LastModified>2026-10-15T10:00:01Z</LastModified><ETag>"game"</ETag></Contents><IsTruncated>false</IsTruncated></ListBucketResult>`
				: `<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Contents><Key>alice/editor/projects/a/Žába &amp; me.json</Key><Size>3</Size><LastModified>2026-10-15T10:00:00Z</LastModified><ETag>"item"</ETag></Contents><Contents><Key>alice/editor/projects/a/</Key><Size>0</Size><LastModified>2026-10-15T10:00:00Z</LastModified></Contents><IsTruncated>true</IsTruncated><NextContinuationToken>page+/=</NextContinuationToken></ListBucketResult>`,
		);
	});
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	const inventory = await Effect.runPromise(fileSystem.listFx("editor/projects/"));
	expect(inventory).toEqual([
		{
			path: "editor/projects/a/Žába & me.json",
			size: 3,
			modifiedAtMs: Date.parse("2026-10-15T10:00:00Z"),
			etag: '"item"',
		},
		{
			path: "editor/projects/a/game.json",
			size: 7,
			modifiedAtMs: Date.parse("2026-10-15T10:00:01Z"),
			etag: '"game"',
		},
	]);
	expect(await Effect.runPromise(fileSystem.listFx("editor/projects/"))).toEqual(inventory);
	expect(dataFetchFn).toHaveBeenCalledTimes(4);
	expect(signingFetchFn.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
		{
			action: "list",
			path: "editor/projects/",
		},
		{
			action: "list",
			path: "editor/projects/",
			continuationToken: "page+/=",
		},
	]);
	expect(
		new URL(String(dataFetchFn.mock.calls[1]?.[0])).searchParams.get("continuation-token"),
	).toBe("page+/=");
});

it("distinguishes missing files from denied and unavailable storage", async () => {
	const dataFetchFn = vi.fn<typeof fetch>(
		async () =>
			new Response(null, {
				status: 404,
			}),
	);
	const { fileSystem } = await createFixtureFn(dataFetchFn);
	expect(await Effect.runPromise(fileSystem.readFx("game/save.serasave"))).toBeNull();
	expect(await Effect.runPromise(fileSystem.statFx("game/save.serasave"))).toBeNull();
	await Effect.runPromise(fileSystem.removeFx("game/save.serasave"));
	for (const status of [
		403,
		503,
	]) {
		dataFetchFn.mockResolvedValue(
			new Response(null, {
				status,
			}),
		);
		const result = await Effect.runPromise(
			Effect.result(fileSystem.readFx("game/save.serasave")),
		);
		expect(result._tag).toBe("Failure");
		if (result._tag === "Failure")
			expect(result.failure).toMatchObject({
				status,
			});
	}
});

it("rejects corrupt, foreign-account and repeating-token inventories instead of exposing a partial tree", async () => {
	const dataFetchFn = vi.fn<typeof fetch>();
	const { fileSystem } = await createFixtureFn(dataFetchFn);
	for (const xml of [
		"<broken>",
		"<Error><Code>AccessDenied</Code></Error>",
		"<ListBucketResult><Contents><Key>bob/game/save.serasave</Key><Size>1</Size><LastModified>2026-10-15T10:00:00Z</LastModified></Contents><IsTruncated>false</IsTruncated></ListBucketResult>",
		"<ListBucketResult><IsTruncated>true</IsTruncated></ListBucketResult>",
		"<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>same</NextContinuationToken></ListBucketResult>",
	]) {
		dataFetchFn.mockImplementation(async () => new Response(xml));
		expect((await Effect.runPromise(Effect.result(fileSystem.listFx(""))))._tag).toBe(
			"Failure",
		);
	}
});

it("aborts the direct S3 download when interrupted while its body is still streaming", async () => {
	let requestSignal: AbortSignal | null | undefined;
	let startedFn: (() => void) | undefined;
	const started = new Promise<void>((resolve) => {
		startedFn = resolve;
	});
	const dataFetchFn = vi.fn<typeof fetch>(async (_input, init) => {
		requestSignal = init?.signal;
		return new Response(
			new ReadableStream({
				pull() {
					startedFn?.();
				},
			}),
		);
	});
	const { fileSystem } = await createFixtureFn(dataFetchFn);
	const controller = new AbortController();
	const reading = Effect.runPromiseExit(fileSystem.readFx("game/save.serasave"), {
		signal: controller.signal,
	});
	await started;
	controller.abort();
	expect((await reading)._tag).toBe("Failure");
	expect(requestSignal?.aborted).toBe(true);
});
