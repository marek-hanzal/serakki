import type { ReadStream } from "node:fs";
import { access, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Cause, Effect, Exit, Fiber, FileSystem } from "effect";
import { expect, it, vi } from "vitest";
import { buildGameDirectoryFx } from "~studio/game-build/fx/buildGameDirectoryFx";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { writeTestGameProjectFx } from "~test/game-directory-support/fx/writeTestGameProjectFx";
import {
	StudioTestUids,
	studioTestConfig,
} from "~test/project-authoring/support/studioTestPayload";

const io = vi.hoisted(() => ({
	readPath: "",
	readStartedFn: () => {},
	readWait: Promise.resolve(),
	streams: new Array<ReadStream>(),
	readClosed: Promise.resolve(),
	reads: 0,
	closedDescriptors: 0,
	writePath: "",
	writeStartedFn: () => {},
	writeWait: Promise.resolve(),
	writeClosed: false,
	writeFinished: Promise.resolve(),
	writeFailure: new Error("Native pack write failed."),
}));
vi.mock("node:fs", async (importOriginalFn) => {
	const native = await importOriginalFn<typeof import("node:fs")>();
	const createReadStreamFn: typeof native.createReadStream = (path, options) => {
		if (path !== io.readPath) return native.createReadStream(path, options);
		const stream = native.createReadStream(path, {
			...(typeof options === "string"
				? {
						encoding: options,
					}
				: options),
			highWaterMark: 1,
			fs: {
				open: native.open,
				close: (fd: number, callback: (error: NodeJS.ErrnoException | null) => void) =>
					native.close(fd, (error) => {
						if (error === null) io.closedDescriptors += 1;
						callback(error);
					}),
				read: (
					fd: number,
					buffer: Buffer,
					offset: number,
					length: number,
					position: number | null,
					callback: (
						error: NodeJS.ErrnoException | null,
						size: number,
						body: Buffer,
					) => void,
				) => {
					io.reads += 1;
					native.read(fd, buffer, offset, length, position, (error, size, body) => {
						io.readStartedFn();
						void io.readWait.then(() => callback(error, size, body));
					});
				},
			},
		});
		io.streams.push(stream);
		io.readClosed = new Promise<void>((resolveFn) => stream.once("close", resolveFn));
		return stream;
	};
	return {
		...native,
		createReadStream: createReadStreamFn,
	};
});
vi.mock("node:fs/promises", async (importOriginalFn) => {
	const native = await importOriginalFn<typeof import("node:fs/promises")>();
	const writeFileFn: typeof native.writeFile = async (path, data, options) => {
		if (path !== io.writePath || !Buffer.isBuffer(data))
			return native.writeFile(path, data, options);
		const handle = await native.open(path, "w");
		const finished = Promise.withResolvers<void>();
		io.writeFinished = finished.promise;
		try {
			await handle.write(data.subarray(0, Math.ceil(data.length / 2)));
			io.writeStartedFn();
			await io.writeWait;
			throw io.writeFailure;
		} finally {
			try {
				await handle.close();
				io.writeClosed = true;
			} finally {
				finished.resolve();
			}
		}
	};
	return {
		...native,
		writeFile: writeFileFn,
	};
});

const createFixtureFn = async (holdInventory: boolean) => {
	const root = await realpath(await mkdtemp(join(tmpdir(), "serakki-build-lifecycle-")));
	await Effect.runPromise(
		writeTestGameProjectFx(root, studioTestConfig).pipe(Effect.provide(TestNodeServicesLayer)),
	);
	const target = join(
		root,
		"build",
		readGameResourcePathFn({
			uid: StudioTestUids.waterArtwork,
			type: "artwork",
		}),
	);
	const native = await Effect.runPromise(
		FileSystem.FileSystem.pipe(Effect.provide(TestNodeServicesLayer)),
	);
	const buildFx = buildGameDirectoryFx({
		input: root,
	}).pipe(
		Effect.provideService(FileSystem.FileSystem, {
			...native,
			stat: (path) =>
				native.stat(path).pipe(
					Effect.tap(() =>
						Effect.sync(() => {
							if (holdInventory && path === target) io.readPath = target;
						}),
					),
				),
		}),
		Effect.provide(TestNodeServicesLayer),
	);
	return {
		root,
		target,
		pack: join(root, "build", "pack.json"),
		buildFx,
	};
};

it("cancels inventory hashing without draining its native stream or publishing a pack", async () => {
	const f = await createFixtureFn(true);
	const started = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	io.readStartedFn = () => started.resolve();
	io.readWait = release.promise;
	const fiber = Effect.runFork(f.buildFx);
	try {
		await started.promise;
		await Effect.runPromise(Fiber.interruptAs(fiber, 123));
		const exit = await Effect.runPromise(Fiber.await(fiber));
		if (!Exit.isFailure(exit)) throw new Error("Cancelled inventory succeeded.");
		expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(
			exit.cause.reasons.every(
				(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 123,
			),
		).toBe(true);
		expect(io.streams).toHaveLength(1);
		expect(io.streams[0]?.destroyed).toBe(true);
		release.resolve();
		await io.readClosed;
		expect(io.reads).toBe(1);
		expect(io.closedDescriptors).toBe(1);
		expect(await readFile(f.target, "utf8")).toBe("opaque media");
		await expect(access(f.pack)).rejects.toThrow();
		expect(await Effect.runPromise(Fiber.await(fiber))).toBe(exit);
	} finally {
		release.resolve();
		await Effect.runPromise(Fiber.interrupt(fiber));
		for (const stream of io.streams) stream.destroy();
		await io.readClosed;
		io.readPath = "";
		await rm(f.root, {
			recursive: true,
			force: true,
		});
	}
});

it("joins an accepted pack write and preserves both its late failure and cancellation", async () => {
	const f = await createFixtureFn(false);
	const started = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	io.writePath = f.pack;
	io.writeStartedFn = () => started.resolve();
	io.writeWait = release.promise;
	const fiber = Effect.runFork(f.buildFx);
	let settled = false;
	try {
		await started.promise;
		const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 456)).then(() => {
			settled = true;
		});
		await setImmediate();
		expect(settled).toBe(false);
		expect(io.writeClosed).toBe(false);
		release.resolve();
		await cancellation;
		const exit = await Effect.runPromise(Fiber.await(fiber));
		if (!Exit.isFailure(exit)) throw new Error("Failed pack write succeeded.");
		expect(io.writeClosed).toBe(true);
		expect(
			exit.cause.reasons.some(
				(reason) => Cause.isFailReason(reason) && reason.error === io.writeFailure,
			),
		).toBe(true);
		expect(
			exit.cause.reasons.some(
				(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 456,
			),
		).toBe(true);
	} finally {
		release.resolve();
		await Effect.runPromise(Fiber.interrupt(fiber));
		io.writePath = "";
		await io.writeFinished;
		await rm(f.root, {
			recursive: true,
			force: true,
		});
	}
});
