import { fstatSync, type ReadStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Cause, Effect, Exit, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { hashGameDirectoryFx } from "~studio/game-directory/fx/hashGameDirectoryFx";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

const reading = vi.hoisted(() => ({
	startedFn: () => {},
	wait: Promise.resolve(),
	streams: new Array<ReadStream>(),
	closed: Promise.resolve(),
	fd: -1,
	closeResults: new Array<{
		readonly fd: number;
		readonly error: NodeJS.ErrnoException | null;
	}>(),
	reads: 0,
}));
vi.mock("node:fs", async (importOriginalFn) => {
	const native = await importOriginalFn<typeof import("node:fs")>();
	const createReadStreamFn: typeof native.createReadStream = (path, options) => {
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
						reading.closeResults.push({
							fd,
							error,
						});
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
					reading.fd = fd;
					reading.reads += 1;
					native.read(fd, buffer, offset, length, position, (error, size, body) => {
						reading.startedFn();
						void reading.wait.then(() => callback(error, size, body));
					});
				},
			},
		});
		reading.streams.push(stream);
		reading.closed = new Promise<void>((resolveFn) => stream.once("close", resolveFn));
		return stream;
	};
	return {
		...native,
		createReadStream: createReadStreamFn,
	};
});

it("cancels an open asset stream without draining it or replacing the interruption Cause", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-hash-cancel-"));
	await Effect.runPromise(
		writeTestGameDirectoryFx(root, studioTestConfig).pipe(
			Effect.provide(TestNodeServicesLayer),
		),
	);
	const started = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	reading.startedFn = () => started.resolve();
	reading.wait = release.promise;
	const fiber = Effect.runFork(
		hashGameDirectoryFx(root).pipe(Effect.provide(TestNodeServicesLayer)),
	);
	try {
		await started.promise;
		expect(fstatSync(reading.fd).isFile()).toBe(true);
		await Effect.runPromise(Fiber.interruptAs(fiber, 123));
		const exit = await Effect.runPromise(Fiber.await(fiber));
		if (!Exit.isFailure(exit)) throw new Error("Cancelled verification succeeded.");
		expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(
			exit.cause.reasons.every(
				(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 123,
			),
		).toBe(true);
		expect(reading.streams).toHaveLength(1);
		expect(reading.streams[0]?.destroyed).toBe(true);
		// Node joins the outstanding native read before it can close its descriptor.
		release.resolve();
		await reading.closed;
		expect(reading.reads).toBe(1);
		expect(reading.streams[0]?.closed).toBe(true);
		expect(reading.closeResults).toEqual([
			{
				fd: reading.fd,
				error: null,
			},
		]);
		expect(await Effect.runPromise(Fiber.await(fiber))).toBe(exit);
	} finally {
		release.resolve();
		await Effect.runPromise(Fiber.interrupt(fiber));
		for (const stream of reading.streams) stream.destroy();
		await reading.closed;
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});
