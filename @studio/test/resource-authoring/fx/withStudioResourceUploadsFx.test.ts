import * as NodeServices from "@effect/platform-node/NodeServices";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { Cause, Effect, Exit, Fiber, FileSystem, type Path, Semaphore } from "effect";
import { expect, it, vi } from "vitest";
import { withStudioResourceUploadsFx } from "~studio/resource-authoring/fx/withStudioResourceUploadsFx";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

const createFilesystemProbeFn = () => {
	const native = Effect.runSync(FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)));
	const handles: Array<{
		closed: boolean;
	}> = [];
	const roots: string[] = [];
	const handleStatesAtCleanup: boolean[][] = [];
	const fileSystem = FileSystem.make({
		...native,
		open: (...args) =>
			Effect.gen(function* () {
				const handle = {
					closed: false,
				};
				// Register first: the actual Node close finalizer completes before this observer.
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						handle.closed = true;
					}),
				);
				const file = yield* native.open(...args);
				handles.push(handle);
				return file;
			}),
		makeTempDirectoryScoped: (options) =>
			Effect.acquireRelease(
				native
					.makeTempDirectory(options)
					.pipe(Effect.tap((root) => Effect.sync(() => roots.push(root)))),
				(root) =>
					Effect.gen(function* () {
						handleStatesAtCleanup.push(handles.map(({ closed }) => closed));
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
					withStudioResourceUploadsFx({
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
		expect(probe.handles).toEqual([
			{
				closed: false,
			},
		]);
	});
	source.failFn();
	expect(await uploading).toMatchObject({
		operation: "upsert-resource",
		message: "The resource upload could not be read.",
	});
	expect(consumeFn).not.toHaveBeenCalled();
	expect(probe.handleStatesAtCleanup).toEqual([
		[
			true,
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
				withStudioResourceUploadsFx({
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
		expect(probe.handles).toEqual([
			{
				closed: false,
			},
		]);
	});
	const interrupted = await Effect.runPromise(
		Fiber.interrupt(uploading).pipe(Effect.andThen(Fiber.await(uploading))),
	);
	expect(Exit.isFailure(interrupted) && Cause.hasInterruptsOnly(interrupted.cause)).toBe(true);
	expect(probe.handleStatesAtCleanup).toEqual([
		[
			true,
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
				withStudioResourceUploadsFx({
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
