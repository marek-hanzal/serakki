import { Effect } from "effect";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { serveResourceFx } from "~/resource-delivery/fx/serveResourceFx";

const nativeFiles = vi.hoisted(() => ({
	createReadStreamFn: vi.fn<typeof import("node:fs").createReadStream>(),
}));

vi.mock("node:fs", async (importOriginal) => {
	const native = await importOriginal<typeof import("node:fs")>();
	nativeFiles.createReadStreamFn.mockImplementation(native.createReadStream);
	return {
		...native,
		createReadStream: nativeFiles.createReadStreamFn,
	};
});

let root = "";
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-resource-stream-")));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("settles unsatisfiable audio ranges and HEAD metadata without opening a native body stream", async () => {
	const location = {
		root,
		path: join(root, "theme.ogg"),
		type: "music" as const,
	};
	await writeFile(location.path, "abcdef");
	const rejected = await Effect.runPromise(
		serveResourceFx(
			new Request("http://localhost/api/media/editor", {
				headers: {
					Range: "bytes=6-",
				},
			}),
			location,
		),
	);
	expect(rejected.status).toBe(416);
	expect(rejected.headers.get("Content-Range")).toBe("bytes */6");
	expect(rejected.body).toBeNull();
	const head = await Effect.runPromise(
		serveResourceFx(
			new Request("http://localhost/api/media/editor", {
				method: "HEAD",
				headers: {
					Range: "bytes=2-3",
				},
			}),
			location,
		),
	);
	expect(head.status).toBe(200);
	expect(head.headers.get("Content-Length")).toBe("6");
	expect(head.headers.get("Content-Range")).toBeNull();
	expect(head.body).toBeNull();
	expect(nativeFiles.createReadStreamFn).not.toHaveBeenCalled();
});

it("closes the actual native file stream when the media consumer cancels its response body", async () => {
	const location = {
		root,
		path: join(root, "theme.ogg"),
		type: "music" as const,
	};
	await writeFile(location.path, Buffer.alloc(1024 * 1024));
	const response = await Effect.runPromise(
		serveResourceFx(new Request("http://localhost/api/media/editor"), location),
	);
	const result = nativeFiles.createReadStreamFn.mock.results[0];
	if (result?.type !== "return" || response.body === null)
		throw new Error("Expected the admitted native body stream.");
	const stream = result.value;
	const reader = response.body.getReader();
	expect((await reader.read()).done).toBe(false);
	expect(stream.closed).toBe(false);
	const closed = new Promise<void>((resolveFn) => stream.once("close", resolveFn));
	await reader.cancel();
	await closed;
	expect(stream.closed).toBe(true);
	expect(stream.destroyed).toBe(true);
	reader.releaseLock();
});
