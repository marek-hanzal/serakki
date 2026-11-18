import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, FileSystem, PlatformError } from "effect";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createFilesystemGameSaveFilesFx } from "~/game-persistence/fx/createFilesystemGameSaveFilesFx";

let root = "";
const key = {
	packageId: "serakki",
};
const errorFn = (method: string) =>
	PlatformError.systemError({
		_tag: "PermissionDenied",
		module: "FileSystem",
		method,
	});
const nativeFn = () =>
	Effect.runPromise(FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)));
const repositoryFn = (fileSystem: FileSystem.FileSystem) =>
	Effect.runPromise(
		createFilesystemGameSaveFilesFx({
			root,
		}).pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provide(NodeServices.layer),
		),
	);
const fatalCauseFn = (exit: Exit.Exit<unknown, unknown>) => {
	expect(Exit.isFailure(exit)).toBe(true);
	if (!Exit.isFailure(exit)) throw new Error("Failed save operation was accepted");
	expect(exit.cause.reasons).toHaveLength(1);
	const reason = exit.cause.reasons[0];
	if (!Cause.isDieReason(reason) || !Cause.isCause(reason.defect))
		throw new Error("Save Cause was flattened");
	return reason.defect;
};
const reasonsFn = (cause: Cause.Cause<unknown>) =>
	cause.reasons.map(({ annotations: _, ...reason }) => reason);
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-save-cause-"));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("keeps partial pending bytes away from the live save and preserves write plus cleanup Causes", async () => {
	const native = await nativeFn(),
		failure = errorFn("writeFile"),
		cleanupFailure = errorFn("remove");
	const writeMixed = Cause.combine(
		Cause.combine(Cause.fail(failure), Cause.die(new Error("Write defect"))),
		Cause.interrupt(),
	);
	const cleanupMixed = Cause.combine(
		Cause.combine(Cause.fail(cleanupFailure), Cause.die(new Error("Cleanup defect"))),
		Cause.interrupt(),
	);
	let rejectWrite = false,
		mixedWrite = false,
		cleanup: "normal" | "typed" | "mixed" = "normal";
	const saves = await repositoryFn({
		...native,
		writeFile: (path, bytes, options) =>
			rejectWrite
				? native
						.writeFile(path, Uint8Array.of(9), options)
						.pipe(
							Effect.andThen(
								Effect.suspend(() =>
									mixedWrite
										? Effect.failCause(writeMixed)
										: Effect.fail(failure),
								),
							),
						)
				: native.writeFile(path, bytes, options),
		remove: (path, options) =>
			path.endsWith("current.serasave.pending")
				? Effect.suspend(() => {
						if (cleanup === "typed") return Effect.fail(cleanupFailure);
						if (cleanup === "mixed") return Effect.failCause(cleanupMixed);
						return native.remove(path, options);
					})
				: native.remove(path, options),
	});
	const old = Uint8Array.of(1, 2, 3),
		pending = join(root, "serakki", "current.serasave.pending");
	await Effect.runPromise(saves.writeFx(key, old));
	const before = await Effect.runPromise(saves.listFx(key));
	rejectWrite = true;
	cleanup = "typed";
	await expect(Effect.runPromise(saves.writeFx(key, Uint8Array.of(4)))).rejects.toMatchObject({
		_tag: "GameSaveFilesError",
		operation: "replace current save",
		cause: failure,
	});
	expect(new Uint8Array(await readFile(pending))).toEqual(Uint8Array.of(9));
	mixedWrite = true;
	cleanup = "normal";
	const writeCause = fatalCauseFn(
		await Effect.runPromiseExit(saves.writeFx(key, Uint8Array.of(4))),
	);
	expect(writeCause.reasons).toMatchObject(reasonsFn(writeMixed));
	expect(await Effect.runPromise(native.exists(pending))).toBe(false);
	mixedWrite = false;
	cleanup = "mixed";
	const combined = await Effect.runPromiseExit(saves.writeFx(key, Uint8Array.of(4)));
	if (Exit.isSuccess(combined)) throw new Error("Failed save operation was accepted");
	const both = combined.cause;
	expect(Cause.hasFails(both)).toBe(false);
	expect(both.reasons).toHaveLength(2);
	expect(both.reasons[0]).toMatchObject({
		_tag: "Die",
		defect: {
			_tag: "GameSaveFilesError",
			operation: "replace current save",
			cause: failure,
		},
	});
	const cleanupReason = both.reasons[1];
	if (!Cause.isDieReason(cleanupReason) || !Cause.isCause(cleanupReason.defect))
		throw new Error("Cleanup Cause was lost");
	expect(cleanupReason.defect.reasons).toMatchObject(reasonsFn(cleanupMixed));
	expect(await Effect.runPromise(saves.readFx(key))).toEqual(old);
	expect(await Effect.runPromise(saves.readFx(key, "5-min"))).toEqual(old);
	expect(await Effect.runPromise(saves.listFx(key))).toEqual(before);
	expect(new Uint8Array(await readFile(pending))).toEqual(Uint8Array.of(9));
	expect(await Effect.runPromise(native.exists(join(root, ".serakki.lock")))).toBe(false);
	rejectWrite = false;
	cleanup = "normal";
	await Effect.runPromise(saves.writeFx(key, Uint8Array.of(5)));
	expect(await Effect.runPromise(saves.readFx(key))).toEqual(Uint8Array.of(5));
	expect(await Effect.runPromise(native.exists(pending))).toBe(false);
});

it("reports fatal cleanup after rename without rolling back the published save or rotating checkpoints", async () => {
	const native = await nativeFn(),
		failure = errorFn("remove");
	const mixed = Cause.combine(
		Cause.combine(Cause.fail(failure), Cause.die(new Error("Published save cleanup defect"))),
		Cause.interrupt(),
	);
	let rejectCleanup = false;
	const saves = await repositoryFn({
		...native,
		remove: (path, options) =>
			path.endsWith("current.serasave.pending") && rejectCleanup
				? Effect.failCause(mixed)
				: native.remove(path, options),
	});
	await Effect.runPromise(saves.writeFx(key, Uint8Array.of(1)));
	await Effect.runPromise(
		native.utimes(join(root, "serakki", "5-min.serasave"), new Date(1000), new Date(1000)),
	);
	const before = await Effect.runPromise(saves.listFx(key));
	rejectCleanup = true;
	const original = fatalCauseFn(
		await Effect.runPromiseExit(saves.writeFx(key, Uint8Array.of(2))),
	);
	expect(original.reasons).toMatchObject(reasonsFn(mixed));
	expect(await Effect.runPromise(saves.readFx(key))).toEqual(Uint8Array.of(2));
	expect(await Effect.runPromise(saves.readFx(key, "5-min"))).toEqual(Uint8Array.of(1));
	expect((await Effect.runPromise(saves.listFx(key))).slice(1)).toEqual(before.slice(1));
	expect(
		await Effect.runPromise(native.exists(join(root, "serakki", "current.serasave.pending"))),
	).toBe(false);
	expect(await Effect.runPromise(native.exists(join(root, ".serakki.lock")))).toBe(false);
	rejectCleanup = false;
	await Effect.runPromise(saves.writeFx(key, Uint8Array.of(3)));
	expect(await Effect.runPromise(saves.readFx(key))).toEqual(Uint8Array.of(3));
});
