import * as NodeServices from "@effect/platform-node/NodeServices";
import { Deferred, Effect, Fiber } from "effect";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { createFilesystemAppearancePreferencesFx } from "~/application-settings/fx/createFilesystemAppearancePreferencesFx";
import { createFilesystemCheatPreferencesFx } from "~/application-settings/fx/createFilesystemCheatPreferencesFx";
import { createFilesystemSoundPreferencesFx } from "~/application-settings/fx/createFilesystemSoundPreferencesFx";
import { createRemotePreferencesFx } from "~/application-settings/fx/createRemotePreferencesFx";
import { createFilesystemLauncherPreferencesFx } from "~/installed-game/fx/createFilesystemLauncherPreferencesFx";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";

const createFilesFn = () => {
	const files = new Map<string, Uint8Array>();
	const rejected = new Set<string>();
	const fileSystem: RemoteFileSystem = {
		readFilesFx: (paths) =>
			Effect.forEach(paths, (path) =>
				fileSystem.readFx(path).pipe(
					Effect.result,
					Effect.map(
						(bytes) =>
							[
								path,
								bytes,
							] as const,
					),
				),
			).pipe(Effect.map((entries) => new Map(entries))),
		writeFilesFx: (files) =>
			Effect.forEach(files, ({ path, bytes, contentType }) =>
				fileSystem.writeFx(path, bytes, contentType),
			).pipe(Effect.asVoid),
		removeFilesFx: (paths) =>
			Effect.forEach(paths, (path) => fileSystem.removeFx(path)).pipe(Effect.asVoid),
		readFx: (path) =>
			Effect.suspend(() =>
				rejected.has(path)
					? Effect.fail(new Error("Read rejected."))
					: Effect.succeed(files.get(path)?.slice() ?? null),
			),
		writeFx: (path, bytes) =>
			Effect.suspend(() =>
				rejected.has(path)
					? Effect.fail(new Error("Upload rejected."))
					: Effect.sync(() => {
							files.set(path, bytes.slice());
						}),
			),
		removeFx: () => Effect.die("Unexpected remove."),
		statFx: () => Effect.die("Unexpected stat."),
		listFx: () => Effect.die("Unexpected list."),
		urlFx: () => Effect.die("Unexpected URL."),
	};
	return {
		files,
		rejected,
		fileSystem,
	};
};

describe("remote preference files", () => {
	it("interchanges independent scalar files with the desktop without conversion", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-remote-preferences-"));
		const storage = createFilesFn();
		const exactPackageId = " exact/\u0000\ud800 ";
		try {
			const preferences = await Effect.runPromise(createRemotePreferencesFx(storage));
			const other = await Effect.runPromise(createRemotePreferencesFx(storage));
			await Effect.runPromise(
				Effect.all(
					[
						preferences.appearancePreferences.writeAccentFx("amber"),
						preferences.cheatPreferences.writeFx(true),
						preferences.soundPreferences.writeVolumeFx("music", 25),
						other.soundPreferences.writeVolumeFx("sfx", 50),
						preferences.launcherPreferences.writeLastPackageIdFx(exactPackageId),
					],
					{
						concurrency: "unbounded",
					},
				),
			);
			for (const [path, bytes] of storage.files) {
				await mkdir(dirname(join(root, path)), {
					recursive: true,
				});
				await writeFile(join(root, path), bytes);
			}
			const desktop = await Effect.runPromise(
				Effect.all({
					appearancePreferences: createFilesystemAppearancePreferencesFx({
						root: join(root, "game/preferences"),
					}),
					cheatPreferences: createFilesystemCheatPreferencesFx({
						root: join(root, "game/preferences"),
					}),
					soundPreferences: createFilesystemSoundPreferencesFx({
						root: join(root, "game/preferences"),
					}),
					launcherPreferences: createFilesystemLauncherPreferencesFx({
						root: join(root, "game/preferences"),
					}),
				}).pipe(Effect.provide(NodeServices.layer)),
			);
			expect(await Effect.runPromise(desktop.appearancePreferences.readAccentFx)).toBe(
				"amber",
			);
			expect(await Effect.runPromise(desktop.cheatPreferences.readFx)).toBe(true);
			expect(await Effect.runPromise(desktop.soundPreferences.readFx)).toEqual({
				master: 100,
				music: 25,
				sfx: 50,
			});
			expect(await Effect.runPromise(desktop.launcherPreferences.readLastPackageIdFx)).toBe(
				exactPackageId,
			);
			await Effect.runPromise(desktop.soundPreferences.writeVolumeFx("music", 70));
			const path = "game/preferences/sound.music.json";
			storage.files.set(path, await readFile(join(root, path)));
			const fresh = await Effect.runPromise(createRemotePreferencesFx(storage));
			expect(await Effect.runPromise(fresh.soundPreferences.readFx)).toEqual({
				master: 100,
				music: 70,
				sfx: 50,
			});
		} finally {
			await rm(root, {
				recursive: true,
				force: true,
			});
		}
	});

	it("recovers malformed preference content like desktop but preserves transport failures", async () => {
		const storage = createFilesFn();
		const path = "game/preferences/appearance.accent.json";
		const preferences = await Effect.runPromise(createRemotePreferencesFx(storage));
		storage.files.set(path, new TextEncoder().encode("not-json"));
		expect(await Effect.runPromise(preferences.appearancePreferences.readAccentFx)).toBe(
			"rose",
		);
		storage.rejected.add(path);
		await expect(
			Effect.runPromise(preferences.appearancePreferences.readAccentFx),
		).rejects.toMatchObject({
			_tag: "PreferenceError",
			operation: "read appearance.accent.json",
		});
		await expect(
			Effect.runPromise(preferences.appearancePreferences.writeAccentFx("blue")),
		).rejects.toMatchObject({
			_tag: "PreferenceError",
			operation: "write appearance.accent.json",
		});
		storage.rejected.clear();
		const oversized = "x".repeat(16 * 1024);
		await expect(
			Effect.runPromise(preferences.launcherPreferences.writeLastPackageIdFx(oversized)),
		).rejects.toMatchObject({
			_tag: "PreferenceError",
		});
		expect(storage.files.has("game/preferences/launcher.last-package.json")).toBe(false);
	});

	it("settles an interrupted admitted scalar upload before a newer control value", async () => {
		const storage = createFilesFn();
		const entered = Effect.runSync(Deferred.make<void>());
		const release = Effect.runSync(Deferred.make<void>());
		const dispatched: number[] = [];
		const preferences = await Effect.runPromise(
			createRemotePreferencesFx({
				fileSystem: {
					...storage.fileSystem,
					writeFx: (path, bytes, contentType) =>
						Effect.gen(function* () {
							const volume: number = JSON.parse(new TextDecoder().decode(bytes));
							dispatched.push(volume);
							if (volume === 25) {
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(release);
							}
							yield* storage.fileSystem.writeFx(path, bytes, contentType);
						}),
				},
			}),
		);
		const first = Effect.runFork(preferences.soundPreferences.writeVolumeFx("music", 25));
		await Effect.runPromise(Deferred.await(entered));
		const second = Effect.runFork(preferences.soundPreferences.writeVolumeFx("music", 75));
		const interrupted = Effect.runPromise(Fiber.interrupt(first));
		expect(dispatched).toEqual([
			25,
		]);
		Effect.runSync(Deferred.succeed(release, undefined));
		await interrupted;
		await Effect.runPromise(Fiber.join(second));
		expect(dispatched).toEqual([
			25,
			75,
		]);
		expect((await Effect.runPromise(preferences.soundPreferences.readFx)).music).toBe(75);
	});
});
