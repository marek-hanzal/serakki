import * as NodePath from "@effect/platform-node/NodePath";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, FileSystem, PlatformError } from "effect";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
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

	it("publishes an atomic replacement only by rename and removes its staging on failure", async () => {
		const target = join(root, "target.json"),
			lock = join(root, ".target.lock");
		await writeFile(target, "old");
		const native = await readNativeFn();
		let rejectRename = true;
		const owner = await createWriteFn({
			...native,
			rename: (from, to) =>
				rejectRename ? Effect.fail(failureFn("rename")) : native.rename(from, to),
		});
		const replaceFx = owner.replaceFileFx({
			lock,
			target,
			bytes: encoder.encode("new"),
			atomic: true,
		});
		await expect(Effect.runPromise(replaceFx)).rejects.toThrow("replacement failed");
		await expect(readFile(target, "utf8")).resolves.toBe("old");
		expect(await readdir(root)).toEqual([
			"target.json",
		]);
		rejectRename = false;
		await expect(Effect.runPromise(replaceFx)).resolves.toBeUndefined();
		await expect(readFile(target, "utf8")).resolves.toBe("new");
		expect(await readdir(root)).toEqual([
			"target.json",
		]);
	});
});
