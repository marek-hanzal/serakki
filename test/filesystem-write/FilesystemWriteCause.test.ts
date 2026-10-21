import * as NodePath from "@effect/platform-node/NodePath";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Deferred, Effect, Exit, FileSystem, PlatformError } from "effect";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";

const encoder = new TextEncoder();
let root = "";
const failureFn = (method: string) =>
	PlatformError.systemError({
		_tag: "PermissionDenied",
		module: "FileSystem",
		method,
	});
const createWriteFn = (fileSystem: FileSystem.FileSystem) =>
	Effect.runPromise(
		createFilesystemWriteFx().pipe(
			Effect.provide(NodePath.layer),
			Effect.provideService(FileSystem.FileSystem, fileSystem),
		),
	);
const readNativeFn = () =>
	Effect.runPromise(FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)));
const fatalCauseFn = (exit: Exit.Exit<unknown, unknown>) => {
	expect(Exit.isFailure(exit)).toBe(true);
	if (!Exit.isFailure(exit)) throw new Error("Failed filesystem operation was accepted");
	expect(exit.cause.reasons).toHaveLength(1);
	const fatal = exit.cause.reasons[0];
	if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
		throw new Error("Compound filesystem Cause was flattened");
	return fatal.defect;
};
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-filesystem-cause-"));
});
afterEach(async () => {
	await rm(root, {
		force: true,
		recursive: true,
	});
});

describe("FilesystemWrite Cause boundaries", () => {
	it("reports an isolated replacement failure, preserves a mixed one and allows a retry", async () => {
		const target = join(root, "target.json"),
			lock = join(root, ".target.lock");
		await writeFile(target, "old");
		const native = await readNativeFn();
		const failure = failureFn("writeFile"),
			defect = new Error("Write finalizer defect");
		let cause = Cause.fail(failure),
			rejectWrite = true;
		const owner = await createWriteFn({
			...native,
			writeFile: (path, bytes, options) =>
				rejectWrite ? Effect.failCause(cause) : native.writeFile(path, bytes, options),
		});
		const replaceFx = owner.replaceFileFx({
			lock,
			target,
			bytes: encoder.encode("new"),
		});
		await expect(Effect.runPromise(replaceFx)).rejects.toThrow("replacement failed");
		await expect(readFile(target, "utf8")).resolves.toBe("old");
		cause = Cause.combine(
			Cause.combine(Cause.fail(failure), Cause.die(defect)),
			Cause.interrupt(),
		);
		const original = fatalCauseFn(await Effect.runPromiseExit(replaceFx));
		expect(original.reasons).toMatchObject(
			cause.reasons.map(({ annotations: _, ...reason }) => reason),
		);
		await expect(readFile(target, "utf8")).resolves.toBe("old");
		expect(await Effect.runPromise(native.exists(lock))).toBe(false);
		rejectWrite = false;
		await expect(Effect.runPromise(replaceFx)).resolves.toBeUndefined();
		await expect(readFile(target, "utf8")).resolves.toBe("new");
	});
	it("retains a batch write failure and sibling cleanup defect until accepted work settles", async () => {
		const native = await readNativeFn();
		const first = join(root, "first.json"),
			second = join(root, "second.json"),
			lock = join(root, ".batch.lock");
		await writeFile(first, "old first");
		await writeFile(second, "old second");
		const bothEntered = Effect.runSync(Deferred.make<void>()),
			finishSecond = Effect.runSync(Deferred.make<void>());
		const firstFailure = failureFn("first write"),
			secondFailure = new Error("Accepted peer cleanup defect");
		let entered = 0,
			settled = false;
		const owner = await createWriteFn({
			...native,
			writeFile: (path, bytes, options) =>
				Effect.gen(function* () {
					entered++;
					if (entered === 2) yield* Deferred.succeed(bothEntered, undefined);
					yield* Deferred.await(bothEntered);
					if (String(path).endsWith("first.json"))
						return yield* Effect.fail(firstFailure);
					yield* Deferred.await(finishSecond);
					yield* native.writeFile(path, bytes, options);
				}).pipe(
					Effect.uninterruptible,
					Effect.ensuring(
						String(path).endsWith("second.json")
							? Effect.die(secondFailure)
							: Effect.void,
					),
				),
		});
		const result = Effect.runPromiseExit(
			owner.replaceIndependentFilesFx({
				lock,
				concurrency: 2,
				files: [
					{
						target: first,
						bytes: encoder.encode("new first"),
					},
					{
						target: second,
						bytes: encoder.encode("accepted second"),
					},
				],
			}),
		).then((exit) => {
			settled = true;
			return exit;
		});
		await Effect.runPromise(Deferred.await(bothEntered));
		await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
		const settledBeforeRelease = settled,
			lockHeldBeforeRelease = await Effect.runPromise(native.exists(lock));
		Effect.runSync(Deferred.succeed(finishSecond, undefined));
		const exit = await result;
		expect(settledBeforeRelease).toBe(false);
		expect(lockHeldBeforeRelease).toBe(true);
		const original = fatalCauseFn(exit);
		expect(original.reasons).toHaveLength(2);
		expect(original.reasons).toMatchObject([
			{
				_tag: "Fail",
				error: {
					_tag: "FilesystemWriteError",
					cause: firstFailure,
				},
			},
			{
				_tag: "Die",
				defect: secondFailure,
			},
		]);

		await expect(readFile(first, "utf8")).resolves.toBe("old first");
		await expect(readFile(second, "utf8")).resolves.toBe("accepted second");
		expect(await Effect.runPromise(native.exists(lock))).toBe(false);
		const healthy = await createWriteFn(native);
		await Effect.runPromise(
			healthy.replaceFileFx({
				lock,
				target: first,
				bytes: encoder.encode("retry"),
			}),
		);
		await expect(readFile(first, "utf8")).resolves.toBe("retry");
	});
});
