import * as NodePath from "@effect/platform-node/NodePath";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Deferred, Effect, Exit, Fiber, FileSystem, Option } from "effect";
import { spawn } from "node:child_process";
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lock as acquireLock } from "proper-lockfile";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FilesystemWriteError } from "~/filesystem-write/error/FilesystemWriteError";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";

vi.mock("proper-lockfile", async (importOriginal) => {
	const original = await importOriginal<typeof import("proper-lockfile")>();
	return {
		...original,
		lock: vi.fn(original.lock),
	};
});

const helper = join(import.meta.dirname, "FilesystemWrite.test", "lock-holder.ts");
const tsx = join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
const encoder = new TextEncoder();
let root = "";

const createWrite = (fileSystem?: FileSystem.FileSystem) =>
	Effect.runPromise(
		fileSystem === undefined
			? createFilesystemWriteFx().pipe(Effect.provide(NodeServices.layer))
			: createFilesystemWriteFx().pipe(
					Effect.provide(NodePath.layer),
					Effect.provideService(FileSystem.FileSystem, fileSystem),
				),
	);

const readNodeFileSystem = () =>
	Effect.runPromise(FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)));

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-filesystem-write-"));
});

afterEach(async () => {
	await rm(root, {
		force: true,
		recursive: true,
	});
});

describe("FilesystemWrite", () => {
	it("joins accepted work and its failed cleanup after compromise, rejecting caught reentry before release", async () => {
		let compromiseFn: ((cause: Error) => void) | undefined;
		const releaseFn = vi.fn(async () => undefined);
		vi.mocked(acquireLock).mockImplementationOnce(async (_lock, options) => {
			compromiseFn = options?.onCompromised;
			return releaseFn;
		});
		const owner = await createWrite();
		const lock = join(root, ".compromised.lock");
		const entered = Effect.runSync(Deferred.make<void>());
		const finishWrite = Effect.runSync(Deferred.make<void>());
		const cleanupFailure = new Error("Accepted cleanup rejection");
		const cleanupDefect = new Error("Accepted cleanup defect");
		const cleanupCause = Cause.combine(
			Cause.combine(Cause.fail(cleanupFailure), Cause.die(cleanupDefect)),
			Cause.interrupt(999_999),
		);
		const recovered: FilesystemWriteError[] = [];
		let settled = false;
		let published = false;
		let reentered = false;
		const result = Effect.runPromiseExit(
			owner
				.withLockFx(
					lock,
					Effect.gen(function* () {
						yield* owner.withLockFx(lock, Deferred.succeed(entered, undefined));
						yield* Deferred.await(finishWrite);
						for (let attempt = 0; attempt < 2; attempt += 1) {
							yield* owner
								.withLockFx(
									lock,
									Effect.sync(() => {
										reentered = true;
									}),
								)
								.pipe(
									Effect.catch((error) =>
										Effect.sync(() => {
											recovered.push(error);
										}),
									),
								);
						}
					}).pipe(
						Effect.uninterruptible,
						Effect.onExit(() => Effect.failCause(cleanupCause)),
					),
				)
				.pipe(
					Effect.tap(() =>
						Effect.sync(() => {
							published = true;
						}),
					),
				),
		).then((exit) => {
			settled = true;
			return exit;
		});
		await Effect.runPromise(Deferred.await(entered));
		expect(compromiseFn).toBeDefined();
		expect(() => compromiseFn?.(new Error("heartbeat lost"))).not.toThrow();
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(settled).toBe(false);
		expect(releaseFn).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(finishWrite, undefined));
		const exit = await result;
		if (Exit.isSuccess(exit)) throw new Error("Compromised work succeeded");
		const fatal = exit.cause.reasons.find(Cause.isDieReason);
		if (fatal === undefined || !Cause.isCause(fatal.defect))
			throw new Error("Compromised lock lost its cleanup Cause");
		const failures = fatal.defect.reasons.filter(Cause.isFailReason);
		expect(failures.map(({ error }) => error)).toEqual([
			recovered[0],
			cleanupFailure,
		]);
		expect(failures[0]?.error).toBe(recovered[0]);
		expect(failures[1]?.error).toBe(cleanupFailure);
		expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(cleanupDefect);
		expect(fatal.defect.reasons.find(Cause.isInterruptReason)?.fiberId).toBe(999_999);
		expect(recovered).toHaveLength(2);
		expect(reentered).toBe(false);
		expect(published).toBe(false);
		expect(releaseFn).toHaveBeenCalledOnce();
		expect(acquireLock).toHaveBeenCalledOnce();
	});

	it("interrupts active work through a typed compromise and releases exactly once", async () => {
		let compromiseFn: ((cause: Error) => void) | undefined;
		const releaseFn = vi.fn(async () => {
			throw Object.assign(new Error("released"), {
				code: "ERELEASED",
			});
		});
		vi.mocked(acquireLock).mockImplementationOnce(async (_lock, options) => {
			compromiseFn = options?.onCompromised;
			return releaseFn;
		});
		const owner = await createWrite();
		const entered = Effect.runSync(Deferred.make<void>());
		let interrupted = false;
		const result = Effect.runPromiseExit(
			owner.withLockFx(
				join(root, ".compromised.lock"),
				Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Effect.never),
					Effect.onInterrupt(() =>
						Effect.sync(() => {
							interrupted = true;
						}),
					),
				),
			),
		);
		await Effect.runPromise(Deferred.await(entered));
		expect(() => compromiseFn?.(new Error("heartbeat lost"))).not.toThrow();
		const exit = await result;
		expect(Exit.isFailure(exit) && exit.cause.reasons).toEqual([
			expect.objectContaining({
				_tag: "Fail",
				error: expect.any(FilesystemWriteError),
			}),
		]);
		expect(interrupted).toBe(true);
		expect(releaseFn).toHaveBeenCalledOnce();
	});

	it("serializes distinct instances by canonical lock while other locks proceed", async () => {
		const nodeFileSystem = await readNodeFileSystem();
		const firstEntered = Effect.runSync(Deferred.make<void>());
		const releaseFirst = Effect.runSync(Deferred.make<void>());
		const sameEntered = Effect.runSync(Deferred.make<void>());
		const first = join(root, "first");
		const same = join(root, "same");
		const other = join(root, "other");
		const canonicalRoot = await Effect.runPromise(nodeFileSystem.realPath(root));
		const canonicalFirst = join(canonicalRoot, "first");
		const canonicalSame = join(canonicalRoot, "same");
		const fileSystem: FileSystem.FileSystem = {
			...nodeFileSystem,
			writeFile: (target, bytes, options) => {
				if (String(target) === canonicalFirst)
					return Deferred.succeed(firstEntered, undefined).pipe(
						Effect.andThen(Deferred.await(releaseFirst)),
						Effect.andThen(nodeFileSystem.writeFile(target, bytes, options)),
					);
				if (String(target) === canonicalSame)
					return Deferred.succeed(sameEntered, undefined).pipe(
						Effect.andThen(nodeFileSystem.writeFile(target, bytes, options)),
					);
				return nodeFileSystem.writeFile(target, bytes, options);
			},
		};
		const [one, two, three] = await Promise.all([
			createWrite(fileSystem),
			createWrite(fileSystem),
			createWrite(fileSystem),
		]);
		const lock = join(root, ".shared.lock");
		const firstWrite = Effect.runPromise(
			one.replaceFileFx({
				lock,
				target: first,
				bytes: encoder.encode("first"),
			}),
		);
		await Effect.runPromise(Deferred.await(firstEntered));
		const sameWrite = Effect.runPromise(
			two.replaceFileFx({
				lock,
				target: same,
				bytes: encoder.encode("same"),
			}),
		);
		await expect(
			Effect.runPromise(
				three.replaceFileFx({
					lock: join(root, ".other.lock"),
					target: other,
					bytes: encoder.encode("other"),
				}),
			),
		).resolves.toBeUndefined();
		expect(Option.isNone(await Effect.runPromise(Deferred.poll(sameEntered)))).toBe(true);
		Effect.runSync(Deferred.succeed(releaseFirst, undefined));
		await Promise.all([
			firstWrite,
			sameWrite,
		]);
	});

	it("retains same-operation reentrancy across a second nested lock", async () => {
		const owner = await createWrite();
		const first = join(root, ".first.lock");
		const second = join(root, ".second.lock");
		await expect(
			Effect.runPromise(
				owner.withLockFx(
					first,
					owner.withLockFx(second, owner.withLockFx(first, Effect.succeed("nested"))),
				),
			),
		).resolves.toBe("nested");
		expect(acquireLock).toHaveBeenCalledTimes(2);
	});

	it("bounds independent replacements under one held lock", async () => {
		const nodeFileSystem = await readNodeFileSystem();
		const fourEntered = Effect.runSync(Deferred.make<void>());
		const releaseWrites = Effect.runSync(Deferred.make<void>());
		let active = 0;
		let entered = 0;
		let maximumActive = 0;
		const fileSystem: FileSystem.FileSystem = {
			...nodeFileSystem,
			writeFile: (target, bytes, options) =>
				String(target).endsWith(".json")
					? Effect.gen(function* () {
							active += 1;
							entered += 1;
							maximumActive = Math.max(maximumActive, active);
							if (entered === 4) yield* Deferred.succeed(fourEntered, undefined);
							yield* Deferred.await(releaseWrites);
							yield* nodeFileSystem.writeFile(target, bytes, options);
						}).pipe(
							Effect.ensuring(
								Effect.sync(() => {
									active -= 1;
								}),
							),
						)
					: nodeFileSystem.writeFile(target, bytes, options),
		};
		const filesystemWrite = await createWrite(fileSystem);
		const files = Array.from(
			{
				length: 5,
			},
			(_unused, index) => ({
				target: join(root, `${index}.json`),
				bytes: encoder.encode(String(index)),
			}),
		);
		const write = Effect.runPromise(
			filesystemWrite.replaceIndependentFilesFx({
				lock: join(root, ".batch.lock"),
				files,
				concurrency: 4,
			}),
		);

		await Effect.runPromise(Deferred.await(fourEntered));
		expect(entered).toBe(4);
		expect(maximumActive).toBe(4);
		Effect.runSync(Deferred.succeed(releaseWrites, undefined));
		await write;

		expect(entered).toBe(5);
		expect(maximumActive).toBe(4);
		await expect(
			Promise.all(files.map(({ target }) => readFile(target, "utf8"))),
		).resolves.toEqual([
			"0",
			"1",
			"2",
			"3",
			"4",
		]);
	});

	it("waits for a live CLI process using the same lock", async () => {
		const child = spawn(process.execPath, [
			tsx,
			helper,
			root,
		]);
		let stderr = "";
		child.stderr.setEncoding("utf8");
		child.stderr.on("data", (chunk: string) => (stderr += chunk));
		const exited = new Promise<void>((resolve, reject) => {
			child.once("error", reject);
			child.once("exit", (code) =>
				code === 0
					? resolve()
					: reject(new Error(stderr || `Lock holder exited with ${code}.`)),
			);
		});
		await new Promise<void>((resolve, reject) => {
			child.stdout.setEncoding("utf8");
			child.stdout.once("data", (chunk: string) =>
				chunk.includes("locked")
					? resolve()
					: reject(new Error(`Unexpected output: ${chunk}`)),
			);
			exited.catch(reject);
		});
		const filesystemWrite = await createWrite();
		const contender = Effect.runPromise(
			filesystemWrite.withLockFx(join(root, ".write.lock"), Effect.void),
		);
		const enteredBeforeRelease = await Promise.race([
			contender.then(() => true),
			new Promise<false>((resolve) => setTimeout(() => resolve(false), 100)),
		]);
		expect(enteredBeforeRelease).toBe(false);
		await exited;
		await expect(contender).resolves.toBeUndefined();
	});

	it("releases a lock after failure and interruption", async () => {
		const one = await createWrite();
		const two = await createWrite();
		const lock = join(root, ".release.lock");
		await expect(Effect.runPromise(one.withLockFx(lock, Effect.fail("failed")))).rejects.toBe(
			"failed",
		);
		const entered = Effect.runSync(Deferred.make<void>());
		const held = await Effect.runPromise(
			one
				.withLockFx(
					lock,
					Deferred.succeed(entered, undefined).pipe(Effect.andThen(Effect.never)),
				)
				.pipe(Effect.forkDetach),
		);
		await Effect.runPromise(Deferred.await(entered));
		await Effect.runPromise(Fiber.interrupt(held));
		await expect(Effect.runPromise(two.withLockFx(lock, Effect.void))).resolves.toBeUndefined();

		const cleanupEntered = Effect.runSync(Deferred.make<void>());
		const finishCleanup = Effect.runSync(Deferred.make<void>());
		const cleanupFailure = new Error("Interrupted cleanup rejection");
		const cleanupDefect = new Error("Interrupted cleanup defect");
		const cleanupCause = Cause.combine(
			Cause.combine(Cause.fail(cleanupFailure), Cause.die(cleanupDefect)),
			Cause.interrupt(999_999),
		);
		const closing = Effect.runFork(
			one.withLockFx(
				lock,
				Effect.void.pipe(
					Effect.onExit(() =>
						Deferred.succeed(cleanupEntered, undefined).pipe(
							Effect.andThen(Deferred.await(finishCleanup)),
							Effect.andThen(Effect.failCause(cleanupCause)),
						),
					),
				),
			),
		);
		await Effect.runPromise(Deferred.await(cleanupEntered));
		const interrupting = Effect.runFork(Fiber.interrupt(closing));
		await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
		const closingPending = closing.pollUnsafe() === undefined;
		const interruptionPending = interrupting.pollUnsafe() === undefined;
		const lockHeld = await Effect.runPromise((await readNodeFileSystem()).exists(lock));
		Effect.runSync(Deferred.succeed(finishCleanup, undefined));
		await Effect.runPromise(Fiber.join(interrupting));
		const closed = await Effect.runPromise(Fiber.await(closing));
		expect(closingPending).toBe(true);
		expect(interruptionPending).toBe(true);
		expect(lockHeld).toBe(true);
		if (Exit.isSuccess(closed)) throw new Error("Interrupted work succeeded");
		const fatal = closed.cause.reasons.find(Cause.isDieReason);
		if (fatal === undefined || !Cause.isCause(fatal.defect))
			throw new Error("Interrupted lock lost its cleanup Cause");
		expect(fatal.defect.reasons.find(Cause.isFailReason)?.error).toBe(cleanupFailure);
		expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(cleanupDefect);
		expect(fatal.defect.reasons.filter(Cause.isFailReason)).toHaveLength(1);
		expect(fatal.defect.reasons.filter(Cause.isDieReason)).toHaveLength(1);
		expect(
			fatal.defect.reasons.some(
				(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 999_999,
			),
		).toBe(true);
		expect(
			fatal.defect.reasons.some(
				(reason) => Cause.isInterruptReason(reason) && reason.fiberId === interrupting.id,
			),
		).toBe(true);
		await expect(Effect.runPromise(two.withLockFx(lock, Effect.void))).resolves.toBeUndefined();

		const nestedEntered = Effect.runSync(Deferred.make<void>());
		const nested = await Effect.runPromise(
			one.withLockFx(
				lock,
				Effect.gen(function* () {
					const fiber = yield* two
						.withLockFx(lock, Deferred.succeed(nestedEntered, undefined))
						.pipe(Effect.forkDetach);
					yield* Effect.sleep("50 millis");
					return {
						entered: Option.isSome(yield* Deferred.poll(nestedEntered)),
						fiber,
					};
				}),
			),
		);
		expect(nested.entered).toBe(false);
		await Effect.runPromise(Deferred.await(nestedEntered));
		await Effect.runPromise(Fiber.await(nested.fiber));
	});
	it("rejects external and non-file targets without recursive cleanup", async () => {
		const outside = await mkdtemp(join(tmpdir(), "serakki-filesystem-external-"));
		const outsideFile = join(outside, "outside.json");
		const directory = join(root, "owned-directory");
		const child = join(directory, "preserved.json");
		try {
			await writeFile(outsideFile, "outside");
			await mkdir(directory);
			await writeFile(child, "preserved");
			const filesystemWrite = await createWrite();
			await expect(
				Effect.runPromise(
					filesystemWrite.replaceFileFx({
						lock: join(root, ".owned.lock"),
						target: outsideFile,
						bytes: encoder.encode("replacement"),
					}),
				),
			).rejects.toThrow("is outside");
			await expect(
				Effect.runPromise(
					filesystemWrite.removeFileFx({
						lock: join(root, ".owned.lock"),
						target: directory,
					}),
				),
			).rejects.toThrow("must be a file");
			await expect(readFile(outsideFile, "utf8")).resolves.toBe("outside");
			await expect(readFile(child, "utf8")).resolves.toBe("preserved");
		} finally {
			await rm(outside, {
				force: true,
				recursive: true,
			});
		}
	});

	it("does not create missing parents while removing an absent exact file", async () => {
		const parent = join(root, "missing");
		const filesystemWrite = await createWrite();
		await expect(
			Effect.runPromise(
				filesystemWrite.removeFileFx({
					lock: join(root, ".owned.lock"),
					target: join(parent, "child.json"),
				}),
			),
		).resolves.toBeUndefined();
		await expect(lstat(parent)).rejects.toMatchObject({
			code: "ENOENT",
		});
	});
});
