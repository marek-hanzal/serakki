import { Effect, Exit, FileSystem, Scope } from "effect";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { createFilesystemPreferencesFx } from "~/application-settings/fx/createFilesystemPreferencesFx";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import * as NodeServices from "@effect/platform-node/NodeServices";

it("preserves accepted memory and the stable file after failed atomic replacement, then persists the latest snapshot", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-preference-replace-"));
	const scope = Scope.makeUnsafe();
	let rejectRename = false;
	let failedRenames = 0;
	try {
		await Effect.runPromise(
			Effect.scoped(
				createFilesystemPreferencesFx({
					root,
				}).pipe(
					Effect.flatMap((preferences) => preferences.cheatPreferences.writeFx(true)),
					Effect.provide(NodeServices.layer),
				),
			),
		);
		const target = join(root, "preferences.json");
		const before = await readFile(target);
		const preferences = await Effect.runPromise(
			Effect.gen(function* () {
				const fileSystem = yield* FileSystem.FileSystem;
				return yield* createFilesystemPreferencesFx({
					root,
				}).pipe(
					Effect.provideService(FileSystem.FileSystem, {
						...fileSystem,
						rename: (from, to) =>
							Effect.suspend(() => {
								if (rejectRename) failedRenames += 1;
								return fileSystem.rename(
									rejectRename ? join(root, "missing") : from,
									to,
								);
							}),
					}),
				);
			}).pipe(Effect.provide(NodeServices.layer), Effect.provideService(Scope.Scope, scope)),
		);
		rejectRename = true;
		await Effect.runPromise(preferences.soundPreferences.writeVolumeFx("music", 25));
		expect((await Effect.runPromise(preferences.soundPreferences.readFx)).music).toBe(25);
		await vi.waitFor(() => expect(failedRenames).toBe(1), {
			timeout: 2_000,
		});
		expect(await readFile(target)).toEqual(before);
		await vi.waitFor(async () => {
			await expect(readFile(`${target}.pending`)).rejects.toMatchObject({
				code: "ENOENT",
			});
		});
		rejectRename = false;
		await Effect.runPromise(preferences.appearancePreferences.writeAccentFx("blue"));
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(PreferencesSchema.parse(JSON.parse(await readFile(target, "utf8")))).toMatchObject({
			sound: {
				...defaultSoundSettings,
				music: 25,
			},
			cheats: true,
			accent: "blue",
		});
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});
