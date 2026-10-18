import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, PlatformError } from "effect";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFilesystemWindowPreferencesFx } from "~electron/main/window/createFilesystemWindowPreferencesFx";

let root = "";
const preferenceDirectory = () => join(root, "serakki", "game", "preferences");
const modePath = () => join(preferenceDirectory(), "window.mode.json");

const createPreferences = (fileSystem?: FileSystem.FileSystem) =>
	Effect.runPromise(
		createFilesystemWindowPreferencesFx({
			root: preferenceDirectory(),
			fileSystem,
		}).pipe(Effect.provide(NodeServices.layer)),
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
	it("round-trips one native window mode with its exact scalar JSON format", async () => {
		const preferences = await createPreferences();
		await Effect.runPromise(preferences.writeModeFx("fullscreen"));
		expect(await readFile(modePath(), "utf8")).toBe('"fullscreen"');
		expect(await Effect.runPromise(preferences.readModeFx)).toBe("fullscreen");
	});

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
		const preferences = await createPreferences({
			...native,
			readFileString: (path, options) =>
				Effect.suspend(() =>
					rejectRead ? Effect.fail(failure) : native.readFileString(path, options),
				),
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
	});
});
