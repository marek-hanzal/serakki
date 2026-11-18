import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, FileSystem, PlatformError } from "effect";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lock as acquireLock } from "proper-lockfile";
import { createFilesystemWindowPreferencesFx } from "~electron/main/window/createFilesystemWindowPreferencesFx";

vi.mock("proper-lockfile", async (importOriginal) => {
	const original = await importOriginal<typeof import("proper-lockfile")>();
	return {
		...original,
		lock: vi.fn(original.lock),
	};
});

let root = "";
const preferenceDirectory = () => join(root, "serakki", "game", "preferences");
const modePath = () => join(preferenceDirectory(), "window.mode.json");

const createPreferences = (fileSystem: FileSystem.FileSystem) =>
	Effect.runPromise(
		createFilesystemWindowPreferencesFx({
			root: preferenceDirectory(),
		}).pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provide(NodeServices.layer),
		),
	);

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-window-"));
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("createFilesystemWindowPreferencesFx", () => {
	it("recovers absent or corrupt content without hiding a supplied filesystem read failure", async () => {
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const failure = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "readFileString",
		});
		let rejectRead = false;
		let mixedRead = false;
		const mixed = Cause.combine(
			Cause.combine(
				Cause.fail(
					PlatformError.systemError({
						_tag: "NotFound",
						module: "FileSystem",
						method: "readFileString",
					}),
				),
				Cause.die(new Error("Read finalizer defect")),
			),
			Cause.interrupt(),
		);
		const preferences = await createPreferences({
			...native,
			readFileString: (path, options) =>
				Effect.suspend(() => {
					if (mixedRead) return Effect.failCause(mixed);
					if (rejectRead) return Effect.fail(failure);
					return native.readFileString(path, options);
				}),
		});
		expect(await Effect.runPromise(preferences.readModeFx)).toBe("default");
		await mkdir(preferenceDirectory(), {
			recursive: true,
		});
		for (const content of [
			"not-json",
			'"unknown-mode"',
		]) {
			await writeFile(modePath(), content);
			expect(await Effect.runPromise(preferences.readModeFx)).toBe("default");
			expect(await readFile(modePath(), "utf8")).toBe(content);
		}
		rejectRead = true;
		await expect(Effect.runPromise(preferences.readModeFx)).rejects.toMatchObject({
			_tag: "PreferenceError",
			operation: "read the window mode preference",
			cause: failure,
		});
		mixedRead = true;
		const exit = await Effect.runPromiseExit(preferences.readModeFx);
		expect(Exit.isFailure(exit)).toBe(true);
		if (!Exit.isFailure(exit)) throw new Error("Mixed NotFound became a successful fallback");
		expect(exit.cause.reasons).toHaveLength(1);
		const fatal = exit.cause.reasons[0];
		if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
			throw new Error("Mixed read Cause was flattened");
		expect(fatal.defect.reasons).toMatchObject(
			mixed.reasons.map(({ annotations: _, ...reason }) => reason),
		);
		mixedRead = false;
		rejectRead = false;
		await writeFile(modePath(), '"fullscreen"');
		expect(await Effect.runPromise(preferences.readModeFx)).toBe("fullscreen");
	});

	it("validates before storage and uses the supplied filesystem under the window lock with failures intact", async () => {
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const failure = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: "writeFile",
		});
		const heldLocks: boolean[] = [];
		let rejectWrite = false;
		const preferences = await createPreferences({
			...native,
			writeFile: (path, bytes, options) =>
				Effect.gen(function* () {
					heldLocks.push(
						yield* native.exists(join(preferenceDirectory(), ".window-mode.lock")),
					);
					if (rejectWrite) return yield* Effect.fail(failure);
					yield* native.writeFile(path, bytes, options);
				}),
		});
		// @ts-expect-error Invalid runtime input must fail validation before filesystem mutation.
		const invalid = preferences.writeModeFx("unknown-mode");
		await expect(Effect.runPromise(invalid)).rejects.toMatchObject({
			_tag: "PreferenceError",
			operation: "persist the window mode preference",
			cause: expect.objectContaining({
				name: "ZodError",
			}),
		});
		expect(heldLocks).toEqual([]);
		expect(await native.exists(preferenceDirectory()).pipe(Effect.runPromise)).toBe(false);
		await Effect.runPromise(preferences.writeModeFx("fullscreen"));
		rejectWrite = true;
		await expect(Effect.runPromise(preferences.writeModeFx("bordered"))).rejects.toMatchObject({
			_tag: "PreferenceError",
			operation: "persist the window mode preference",
			cause: {
				_tag: "FilesystemWriteError",
				cause: failure,
			},
		});
		expect(heldLocks).toEqual([
			true,
			true,
		]);
		expect(await readFile(modePath(), "utf8")).toBe('"fullscreen"');
		const releaseFailure = new Error("Lock release failed");
		const original = await vi.importActual<typeof import("proper-lockfile")>("proper-lockfile");
		vi.mocked(acquireLock).mockImplementationOnce(async (lock, options) => {
			const release = await original.lock(lock, options);
			return async () => {
				await release();
				throw releaseFailure;
			};
		});
		const exit = await Effect.runPromiseExit(preferences.writeModeFx("bordered"));
		expect(Exit.isFailure(exit)).toBe(true);
		if (!Exit.isFailure(exit)) throw new Error("Failed native write was accepted");
		expect(exit.cause.reasons).toHaveLength(1);
		const fatal = exit.cause.reasons[0];
		if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
			throw new Error("Write and release Causes were flattened");
		expect(fatal.defect.reasons).toMatchObject([
			{
				_tag: "Fail",
				error: {
					_tag: "FilesystemWriteError",
					cause: failure,
				},
			},
			{
				_tag: "Fail",
				error: {
					_tag: "FilesystemWriteError",
					cause: releaseFailure,
				},
			},
		]);
		expect(await readFile(modePath(), "utf8")).toBe('"fullscreen"');
		expect(
			await native
				.exists(join(preferenceDirectory(), ".window-mode.lock"))
				.pipe(Effect.runPromise),
		).toBe(false);
		rejectWrite = false;
		await Effect.runPromise(preferences.writeModeFx("bordered"));
		expect(await readFile(modePath(), "utf8")).toBe('"bordered"');
	});
});
