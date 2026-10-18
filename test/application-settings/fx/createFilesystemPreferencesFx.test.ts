import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem } from "effect";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createFilesystemPreferencesFx } from "~/application-settings/fx/createFilesystemPreferencesFx";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";

it("preserves the live snapshot and removes its temporary file when native replacement fails", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-preference-replace-"));
	let rejectRename = false;
	try {
		const preferences = await Effect.runPromise(
			Effect.gen(function* () {
				const fileSystem = yield* FileSystem.FileSystem;
				return yield* createFilesystemPreferencesFx({
					root,
				}).pipe(
					Effect.provideService(FileSystem.FileSystem, {
						...fileSystem,
						rename: (from, to) =>
							Effect.suspend(() =>
								fileSystem.rename(rejectRename ? join(root, "missing") : from, to),
							),
					}),
				);
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		await Effect.runPromise(preferences.cheatPreferences.writeFx(true));
		const target = join(root, "preferences.json");
		const before = await readFile(target);
		rejectRename = true;
		await expect(
			Effect.runPromise(preferences.soundPreferences.writeVolumeFx("music", 25)),
		).rejects.toMatchObject({
			_tag: "PreferenceError",
		});
		expect(await readFile(target)).toEqual(before);
		await expect(readFile(`${target}.pending`)).rejects.toMatchObject({
			code: "ENOENT",
		});
		rejectRename = false;
		await Effect.runPromise(preferences.appearancePreferences.writeAccentFx("blue"));
		expect(PreferencesSchema.parse(JSON.parse(await readFile(target, "utf8")))).toMatchObject({
			sound: defaultSoundSettings,
			cheats: true,
			accent: "blue",
		});
	} finally {
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});
