import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, Exit, Scope } from "effect";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createFilesystemPreferencesFx } from "~/application-settings/fx/createFilesystemPreferencesFx";
import { createRemotePreferencesFx } from "~/application-settings/fx/createRemotePreferencesFx";
import { createFilesystemWindowPreferencesFx } from "~electron/main/window/createFilesystemWindowPreferencesFx";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

it("interchanges one complete snapshot across Bunny and atomic desktop persistence while keeping window mode local", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-preferences-"));
	const storage = await Effect.runPromise(createGameGrantFixtureFx());
	const exactPackageId = " exact/\u0000\ud800 ";
	const path = "game/preferences.json";
	const desktopScope = Scope.makeUnsafe();
	try {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const remote = yield* createRemotePreferencesFx({
						fileSystem: storage.files,
					});
					yield* Effect.all(
						[
							remote.appearancePreferences.writeAccentFx("amber"),
							remote.cheatPreferences.writeFx(true),
							remote.soundPreferences.writeVolumeFx("music", 25),
							remote.soundPreferences.writeVolumeFx("sfx", 50),
							remote.launcherPreferences.writeLastPackageIdFx(exactPackageId),
						],
						{
							concurrency: "unbounded",
						},
					);
				}),
			),
		);
		expect([
			...storage.objects.keys(),
		]).toEqual([
			path,
		]);
		const bytes = storage.objects.get(path)?.bytes;
		if (bytes === undefined) throw new Error("Missing preferences snapshot.");
		await mkdir(join(root, "game"), {
			recursive: true,
		});
		await writeFile(join(root, path), bytes);
		const desktop = await Effect.runPromise(
			createFilesystemPreferencesFx({
				root: join(root, "game"),
			}).pipe(
				Effect.provide(NodeServices.layer),
				Effect.provideService(Scope.Scope, desktopScope),
			),
		);
		const window = await Effect.runPromise(
			createFilesystemWindowPreferencesFx({
				root: join(root, "game/preferences"),
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		await Effect.runPromise(window.writeModeFx("default"));
		expect(await Effect.runPromise(desktop.appearancePreferences.readAccentFx)).toBe("amber");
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
		await Effect.runPromise(Scope.close(desktopScope, Exit.void));
		expect(await readFile(join(root, "game/preferences/window.mode.json"), "utf8")).toBe(
			'"default"',
		);
		storage.objects.set(path, {
			bytes: await readFile(join(root, path)),
			modifiedAtMs: 1,
		});
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fresh = yield* createRemotePreferencesFx({
						fileSystem: storage.files,
					});
					expect(yield* fresh.soundPreferences.readFx).toEqual({
						master: 100,
						music: 70,
						sfx: 50,
					});
					expect(yield* fresh.cheatPreferences.readFx).toBe(true);
					expect(yield* fresh.launcherPreferences.readLastPackageIdFx).toBe(
						exactPackageId,
					);
				}),
			),
		);
	} finally {
		await Effect.runPromise(Scope.close(desktopScope, Exit.void));
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});
