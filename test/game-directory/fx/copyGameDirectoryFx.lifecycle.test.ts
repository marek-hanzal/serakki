import { mkdtemp, open, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { expect, it } from "vitest";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { copyGameDirectoryFx } from "~/game-directory/fx/copyGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

const io = {
	path: "",
	startedFn: () => {},
	wait: Promise.resolve(),
	finished: Promise.resolve(),
	closed: false,
	reject: false,
	failure: Object.assign(new Error("Native copy failed after partial output."), {
		code: "EIO",
	}),
	copies: new Array<string>(),
	events: new Array<string>(),
};

const createFixtureFn = async (reject: boolean) => {
	const root = await realpath(await mkdtemp(join(tmpdir(), "serakki-copy-settlement-")));
	const input = join(root, "input");
	const output = join(root, "output");
	await Effect.runPromise(
		writeTestGameDirectoryFx(input, testGameDirectoryConfig).pipe(
			Effect.provide(NodeServices.layer),
		),
	);
	const directory = await Effect.runPromise(
		readGameDirectoryFx({
			input,
		}).pipe(Effect.provide(NodeServices.layer)),
	);
	const first = directory.resources[0];
	if (first === undefined) throw new Error("Expected copied media.");
	const sourcePack = await readFile(join(input, "pack.json"));
	const started = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	io.path = join(output, readGameResourcePathFn(first));
	io.startedFn = () => started.resolve();
	io.wait = release.promise;
	io.closed = false;
	io.reject = reject;
	io.copies = [];
	io.events = [];
	const native = await Effect.runPromise(
		FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
	);
	const fiber = Effect.runFork(
		copyGameDirectoryFx({
			input,
			output,
		}).pipe(
			Effect.provideService(FileSystem.FileSystem, {
				...native,
				copyFile: (source, target) =>
					Effect.suspend(() => {
						io.copies.push(target);
						if (target !== io.path) return native.copyFile(source, target);
						return Effect.callback<void, PlatformError.PlatformError>((resumeFn) => {
							const finished = Promise.withResolvers<void>();
							io.finished = finished.promise;
							void (async () => {
								const body = await readFile(source);
								const handle = await open(target, "w");
								try {
									const middle = Math.ceil(body.length / 2);
									await handle.write(body.subarray(0, middle));
									io.events.push("copy started");
									io.startedFn();
									await io.wait;
									if (io.reject) throw io.failure;
									await handle.write(body.subarray(middle));
								} finally {
									await handle.close();
									io.closed = true;
									io.events.push("copy closed");
								}
							})()
								.then(
									() => resumeFn(Effect.void),
									(cause: unknown) =>
										resumeFn(
											Effect.fail(
												PlatformError.systemError({
													_tag: "Unknown",
													module: "FileSystem",
													method: "copyFile",
													cause,
												}),
											),
										),
								)
								.finally(() => finished.resolve());
						});
					}),
			}),
			Effect.onExit(() =>
				Effect.sync(() => io.events.push("cleanup")).pipe(
					Effect.andThen(
						native.remove(output, {
							recursive: true,
							force: true,
						}),
					),
				),
			),
			Effect.provide(NodeServices.layer),
		),
	);
	return {
		root,
		input,
		sourcePack,
		output,
		started,
		release,
		fiber,
		native,
	};
};

it("joins the accepted native copy before cleanup and admits no further file after cancellation", async () => {
	const f = await createFixtureFn(false);
	try {
		await f.started.promise;
		const cancellation = Effect.runPromise(Fiber.interruptAs(f.fiber, 731));
		await setImmediate();
		expect(f.fiber.pollUnsafe()).toBeUndefined();
		expect(io.closed).toBe(false);
		expect(io.events).not.toContain("cleanup");
		f.release.resolve();
		await cancellation;
		const exit = await Effect.runPromise(Fiber.await(f.fiber));
		if (!Exit.isFailure(exit)) throw new Error("Cancelled copy succeeded.");
		expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(
			exit.cause.reasons.every(
				(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 731,
			),
		).toBe(true);
		expect(io.copies).toEqual([
			join(f.output, "pack.json"),
			io.path,
		]);
		expect(io.events).toEqual([
			"copy started",
			"copy closed",
			"cleanup",
		]);
		expect(await Effect.runPromise(f.native.exists(f.output))).toBe(false);
		expect(await readFile(join(f.input, "pack.json"))).toEqual(f.sourcePack);
	} finally {
		f.release.resolve();
		await Effect.runPromise(Fiber.interrupt(f.fiber));
		await io.finished;
		io.path = "";
		await rm(f.root, {
			recursive: true,
			force: true,
		});
	}
});

it("keeps the late native copy error alongside cancellation before allowing destination cleanup", async () => {
	const f = await createFixtureFn(true);
	try {
		await f.started.promise;
		const cancellation = Effect.runPromise(Fiber.interruptAs(f.fiber, 732));
		await setImmediate();
		f.release.resolve();
		await cancellation;
		const exit = await Effect.runPromise(Fiber.await(f.fiber));
		if (!Exit.isFailure(exit)) throw new Error("Failed native copy succeeded.");
		const failure = exit.cause.reasons.find(Cause.isFailReason);
		if (failure === undefined || !PlatformError.isPlatformError(failure.error))
			throw new Error("Late native copy error was lost.");
		expect(failure.error.cause).toBe(io.failure);
		expect(
			exit.cause.reasons.some(
				(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 732,
			),
		).toBe(true);
		expect(io.events).toEqual([
			"copy started",
			"copy closed",
			"cleanup",
		]);
		expect(await Effect.runPromise(f.native.exists(f.output))).toBe(false);
	} finally {
		f.release.resolve();
		await Effect.runPromise(Fiber.interrupt(f.fiber));
		await io.finished;
		io.path = "";
		await rm(f.root, {
			recursive: true,
			force: true,
		});
	}
});
