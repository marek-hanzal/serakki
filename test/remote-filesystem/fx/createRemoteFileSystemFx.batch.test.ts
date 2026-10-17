import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createFixtureFn } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.test/fixture";

it("signs 100 files in two metadata requests per operation and bounds direct S3 concurrency", async () => {
	const objects = new Map<string, Uint8Array>();
	let active = 0;
	let maximumActive = 0;
	const dataFetchFn = vi.fn<typeof fetch>(async (input, init) => {
		active += 1;
		maximumActive = Math.max(maximumActive, active);
		await new Promise<void>((resolve) => queueMicrotask(resolve));
		try {
			const path = new URL(String(input)).pathname;
			expect(path).toMatch(/^\/user-files\/alice\/editor\/projects\/a\/items\//);
			expect(init?.credentials).toBe("omit");
			if (init?.method === "PUT") {
				objects.set(path, new Uint8Array(await new Response(init.body).arrayBuffer()));
				return new Response(null);
			}
			if (init?.method === "DELETE") {
				objects.delete(path);
				return new Response(null, {
					status: 204,
				});
			}
			const bytes = objects.get(path);
			return new Response(bytes === undefined ? null : Uint8Array.from(bytes));
		} finally {
			active -= 1;
		}
	});
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	const files = Array.from(
		{
			length: 100,
		},
		(_, index) => ({
			path: `editor/projects/a/items/item-${index}.json`,
			bytes: new Uint8Array([
				index,
			]),
			contentType: "application/json",
		}),
	);
	await Effect.runPromise(fileSystem.writeFilesFx(files));
	expect(signingFetchFn).toHaveBeenCalledTimes(2);
	expect(objects.size).toBe(100);
	const paths = files.map((file) => file.path);
	const read = await Effect.runPromise(fileSystem.readFilesFx(paths));
	expect(signingFetchFn).toHaveBeenCalledTimes(4);
	for (const file of files) expect(read.get(file.path)).toEqual(file.bytes);
	await Effect.runPromise(fileSystem.removeFilesFx(paths));
	expect(signingFetchFn).toHaveBeenCalledTimes(6);
	expect(objects.size).toBe(0);
	expect(dataFetchFn).toHaveBeenCalledTimes(300);
	expect(maximumActive).toBe(8);
	const metadata = signingFetchFn.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
	expect(metadata.map((chunk) => chunk.length)).toEqual([
		64,
		36,
		64,
		36,
		64,
		36,
	]);
	expect(JSON.stringify(metadata)).not.toContain('"bytes"');
});

it("rejects a partial batch grant before sending any file to an unpaired URL", async () => {
	const dataFetchFn = vi.fn<typeof fetch>();
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	signingFetchFn.mockResolvedValue(
		Response.json([
			{
				url: "https://storage.example.test/alice/a",
				method: "GET",
				prefix: "alice/",
				expiresAt: Math.floor(Date.now() / 1000) + 300,
			},
		]),
	);
	expect(
		(
			await Effect.runPromise(
				Effect.result(
					fileSystem.readFilesFx([
						"a.json",
						"b.json",
					]),
				),
			)
		)._tag,
	).toBe("Failure");
	expect(dataFetchFn).not.toHaveBeenCalled();
});
