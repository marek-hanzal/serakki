import * as NodeServices from "@effect/platform-node/NodeServices";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Fiber, FileSystem, type Path, Semaphore } from "effect";
import { expect, it, vi } from "vitest";
import { withEditorResourceUploadsFx } from "~/resource-authoring/fx/withEditorResourceUploadsFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

const createFilesystemProbeFn = () => {
	const native = Effect.runSync(FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)));
	const handles: FileSystem.File[] = [];
	const roots: string[] = [];
	const handleStatesAtCleanup: unknown[] = [];
	const fileSystem = FileSystem.make({
		...native,
		open: (...args) =>
			native.open(...args).pipe(Effect.tap((file) => Effect.sync(() => handles.push(file)))),
		makeTempDirectoryScoped: (options) =>
			Effect.acquireRelease(
				native
					.makeTempDirectory(options)
					.pipe(Effect.tap((root) => Effect.sync(() => roots.push(root)))),
				(root) =>
					Effect.gen(function* () {
						// The real descriptor must be closed before native temporary-directory removal starts.
						const states = yield* Effect.forEach(handles, (file) =>
							Effect.result(file.stat),
						);
						handleStatesAtCleanup.push(states);
						yield* native.remove(root, {
							recursive: true,
						});
					}).pipe(Effect.orDie),
			),
	});
	const provideFx = <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provide(NodeServices.layer),
		);
	return {
		handles,
		roots,
		handleStatesAtCleanup,
		provideFx,
	};
};

const partialUploadFn = () => {
	let source: ReadableStreamDefaultController<Uint8Array> | undefined;
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			source = controller;
			controller.enqueue(
				new TextEncoder().encode(
					'--boundary\r\nContent-Disposition: form-data; name="files"; filename="track.ogg"\r\nContent-Type: application/octet-stream\r\n\r\npartial',
				),
			);
		},
	});
	const init = {
		method: "POST",
		headers: {
			"Content-Type": "multipart/form-data; boundary=boundary",
		},
		body,
		duplex: "half",
	};
	return {
		request: new Request("http://localhost/upload", init),
		failFn: () => source?.error(new Error("Request aborted.")),
	};
};

it("closes native file handles before removing staging and releasing the transfer permit after a failed multipart body", async () => {
	const probe = createFilesystemProbeFn();
	const source = partialUploadFn();
	const transfers = Effect.runSync(Semaphore.make(1));
	const consumeFn = vi.fn(() => Effect.void);
	const uploading = Effect.runPromise(
		probe.provideFx(
			Effect.flip(
				transfers.withPermits(1)(
					withEditorResourceUploadsFx({
						request: source.request,
						operation: "upsert-resource",
						useFx: consumeFn,
					}),
				),
			),
		),
	);
	await vi.waitFor(async () => {
		const root = probe.roots[0];
		if (root === undefined) throw new Error("Upload staging has not started.");
		expect((await readFile(join(root, "track.ogg"))).length).toBeGreaterThan(0);
		expect(probe.handles).toHaveLength(1);
	});
	source.failFn();
	expect(await uploading).toMatchObject({
		operation: "upsert-resource",
		message: "The resource upload could not be read.",
	});
	expect(consumeFn).not.toHaveBeenCalled();
	expect(probe.handleStatesAtCleanup).toMatchObject([
		[
			{
				_tag: "Failure",
				failure: {
					reason: {
						cause: {
							code: "EBADF",
						},
					},
				},
			},
		],
	]);
	await expect(stat(probe.roots[0]!)).rejects.toMatchObject({
		code: "ENOENT",
	});
	expect(await Effect.runPromise(transfers.withPermits(1)(Effect.succeed("settled")))).toBe(
		"settled",
	);
});

it("joins native file closure before scoped staging removal and permit release on fiber interruption", async () => {
	const probe = createFilesystemProbeFn();
	const source = partialUploadFn();
	const transfers = Effect.runSync(Semaphore.make(1));
	const consumeFn = vi.fn(() => Effect.void);
	const uploading = Effect.runFork(
		probe.provideFx(
			transfers.withPermits(1)(
				withEditorResourceUploadsFx({
					request: source.request,
					operation: "upsert-resource",
					useFx: consumeFn,
				}),
			),
		),
	);
	await vi.waitFor(async () => {
		const root = probe.roots[0];
		if (root === undefined) throw new Error("Upload staging has not started.");
		expect((await readFile(join(root, "track.ogg"))).length).toBeGreaterThan(0);
		expect(probe.handles).toHaveLength(1);
	});
	await Effect.runPromise(Fiber.interrupt(uploading));
	expect(probe.handleStatesAtCleanup).toMatchObject([
		[
			{
				_tag: "Failure",
				failure: {
					reason: {
						cause: {
							code: "EBADF",
						},
					},
				},
			},
		],
	]);
	expect(consumeFn).not.toHaveBeenCalled();
	await expect(stat(probe.roots[0]!)).rejects.toMatchObject({
		code: "ENOENT",
	});
	expect(await Effect.runPromise(transfers.withPermits(1)(Effect.succeed("settled")))).toBe(
		"settled",
	);
});

it("retains filename-bearing JSON as an uploaded file through canonical resource admission and cleans it after rejection", async () => {
	const probe = createFilesystemProbeFn();
	const form = new FormData();
	form.append(
		"files",
		new File(
			[
				'{"authored":true}',
			],
			"metadata.json",
			{
				type: "application/json",
			},
		),
	);
	const failure = new ProjectRepositoryError({
		operation: "upsert-resource",
		message: "Unsupported resource content.",
	});
	const consumeFn = vi.fn(
		(
			files: readonly {
				readonly name: string;
				readonly path: string;
			}[],
		) =>
			Effect.gen(function* () {
				expect(files).toHaveLength(1);
				expect(files[0]?.name).toBe("metadata.json");
				const fs = yield* FileSystem.FileSystem;
				expect(yield* fs.readFileString(files[0]!.path).pipe(Effect.orDie)).toBe(
					'{"authored":true}',
				);
				return yield* Effect.fail(failure);
			}).pipe(Effect.provide(NodeServices.layer)),
	);
	const result = await Effect.runPromise(
		probe.provideFx(
			Effect.flip(
				withEditorResourceUploadsFx({
					request: new Request("http://localhost/upload", {
						method: "POST",
						body: form,
					}),
					operation: "upsert-resource",
					useFx: consumeFn,
				}),
			),
		),
	);
	expect(result).toBe(failure);
	expect(consumeFn).toHaveBeenCalledOnce();
	await expect(stat(probe.roots[0]!)).rejects.toMatchObject({
		code: "ENOENT",
	});
});
