// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createFixtureFn } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.test/fixture";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

it("sends file bytes only to the exact signed S3 object without application headers or cookies", async () => {
	const bytes = new Uint8Array([
		0,
		1,
		255,
	]);
	const dataFetchFn = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(String(input));
		expect(url.origin).toBe("https://de-s3.storage.example.test");
		expect(url.pathname).toBe("/user-files/alice/studio/projects/a/artwork/icon.avif");
		expect(init?.credentials).toBe("omit");
		expect(new Headers(init?.headers).has("x-serakki-client")).toBe(false);
		expect(new Headers(init?.headers).has("cookie")).toBe(false);
		if (init?.method === "PUT") {
			expect(new Uint8Array(await new Response(init.body).arrayBuffer())).toEqual(bytes);
			return new Response(null);
		}
		return new Response(bytes);
	});
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	const path = "studio/projects/a/artwork/icon.avif";
	await Effect.runPromise(fileSystem.writeFx(path, bytes, "image/avif"));
	expect(dataFetchFn.mock.calls[0]?.[1]?.method).toBe("PUT");
	expect(dataFetchFn.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
	expect(await Effect.runPromise(fileSystem.readFx(path))).toEqual(bytes);
	expect(dataFetchFn.mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
	if (fileSystem.downloadUrlFx === undefined) throw new Error("Missing download capability.");
	const downloads = signingFetchFn.mock.calls.length;
	const download = await Effect.runPromise(
		fileSystem.downloadUrlFx(path, "original-version", '"original-object"'),
	);
	expect(signingFetchFn).toHaveBeenCalledTimes(downloads);
	expect(download).toMatchObject({
		etag: '"original-object"',
	});
	const url = new URL(await Effect.runPromise(useMediaUrlFx(download, Effect.succeed)));
	expect(url.origin).toBe("https://de-s3.storage.example.test");
	expect(url.pathname).toBe("/user-files/alice/studio/projects/a/artwork/icon.avif");
	expect(url.searchParams.has("X-Amz-Signature")).toBe(true);
	expect(dataFetchFn).toHaveBeenCalledTimes(2);
});

it("reads paginated S3 inventory directly and retains relative desktop paths and replacement identities", async () => {
	const dataFetchFn = vi.fn<typeof fetch>(async (input) => {
		const url = new URL(String(input));
		expect(url.searchParams.get("prefix")).toBe("alice/studio/projects/");
		return new Response(
			url.searchParams.has("continuation-token")
				? `<ListBucketResult><Contents><Key>alice/studio/projects/a/game.json</Key><Size>7</Size><LastModified>2026-10-15T10:00:01Z</LastModified><ETag>"game"</ETag></Contents><IsTruncated>false</IsTruncated></ListBucketResult>`
				: `<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Contents><Key>alice/studio/projects/a/Žába &amp; me.json</Key><Size>3</Size><LastModified>2026-10-15T10:00:00Z</LastModified><ETag>"item"</ETag></Contents><Contents><Key>alice/studio/projects/a/</Key><Size>0</Size><LastModified>2026-10-15T10:00:00Z</LastModified></Contents><IsTruncated>true</IsTruncated><NextContinuationToken>page+/=</NextContinuationToken></ListBucketResult>`,
		);
	});
	const { fileSystem } = await createFixtureFn(dataFetchFn);
	const inventory = await Effect.runPromise(fileSystem.listFx("studio/projects/"));
	expect(inventory).toEqual([
		{
			path: "studio/projects/a/Žába & me.json",
			size: 3,
			modifiedAtMs: Date.parse("2026-10-15T10:00:00Z"),
			etag: '"item"',
		},
		{
			path: "studio/projects/a/game.json",
			size: 7,
			modifiedAtMs: Date.parse("2026-10-15T10:00:01Z"),
			etag: '"game"',
		},
	]);
	expect(
		new URL(String(dataFetchFn.mock.calls[1]?.[0])).searchParams.get("continuation-token"),
	).toBe("page+/=");
});

it("distinguishes a missing save from denied storage", async () => {
	const dataFetchFn = vi.fn<typeof fetch>(
		async () =>
			new Response(null, {
				status: 404,
			}),
	);
	const { fileSystem } = await createFixtureFn(dataFetchFn);
	expect(await Effect.runPromise(fileSystem.readFx("game/save.serasave"))).toBeNull();
	expect(dataFetchFn.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
	const denied = new Response(null, {
		status: 403,
	});
	dataFetchFn.mockResolvedValue(denied);
	const result = await Effect.runPromise(Effect.result(fileSystem.readFx("game/save.serasave")));
	expect(result._tag).toBe("Failure");
	if (result._tag === "Failure") expect(result.failure).toBe(denied);
	expect(dataFetchFn.mock.calls[1]?.[1]?.signal?.aborted).toBe(true);
});

it("rejects foreign-account and repeating-token inventories instead of exposing a partial tree", async () => {
	const dataFetchFn = vi.fn<typeof fetch>();
	const { fileSystem } = await createFixtureFn(dataFetchFn);
	for (const xml of [
		"<ListBucketResult><Contents><Key>bob/game/save.serasave</Key><Size>1</Size><LastModified>2026-10-15T10:00:00Z</LastModified></Contents><IsTruncated>false</IsTruncated></ListBucketResult>",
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
