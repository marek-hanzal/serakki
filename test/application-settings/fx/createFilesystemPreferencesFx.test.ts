import { Cause, Effect, Exit, FileSystem, PlatformError, Scope } from "effect";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
		const target = join(root, "preferences.json");
		await writeFile(
			target,
			JSON.stringify({
				sound: defaultSoundSettings,
				cheats: false,
				accent: "blue",
				lastPackageId: null,
			}),
		);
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
		await Effect.runPromise(preferences.cursorSizePreferences.writeFx(64));
		await Effect.runPromise(preferences.gameOnboardingPreferences.writeFx(true));
		await Effect.runPromise(preferences.simpleModePreferences.writeFx(true));
		await Effect.runPromise(preferences.graphicsPreferences.writeFx("shadows", false));
		await Effect.runPromise(
			preferences.graphicsPreferences.writeFx("advancedMaterials", false),
		);
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(PreferencesSchema.parse(JSON.parse(await readFile(target, "utf8")))).toMatchObject({
			sound: {
				...defaultSoundSettings,
				music: 25,
			},
			cheats: true,
			accent: "blue",
			cursorSize: 64,
			tutorialSeen: true,
			simpleMode: true,
			graphics: {
				shadows: false,
				advancedMaterials: false,
			},
		});
		await Effect.runPromise(
			Effect.scoped(
				createFilesystemPreferencesFx({
					root,
				}).pipe(
					Effect.flatMap((reopened) =>
						Effect.gen(function* () {
							expect(yield* reopened.appearancePreferences.readAccentFx).toBe("blue");
							expect(yield* reopened.cursorSizePreferences.readFx).toBe(64);
							expect(yield* reopened.gameOnboardingPreferences.readFx).toBe(true);
							expect(yield* reopened.simpleModePreferences.readFx).toBe(true);
							expect(yield* reopened.graphicsPreferences.readFx).toEqual({
								shadows: false,
								advancedMaterials: false,
							});
							yield* reopened.gameOnboardingPreferences.writeFx(false);
							expect((yield* reopened.soundPreferences.readFx).music).toBe(25);
						}),
					),
					Effect.provide(NodeServices.layer),
				),
			),
		);
		expect(PreferencesSchema.parse(JSON.parse(await readFile(target, "utf8")))).toMatchObject({
			tutorialSeen: false,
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

it("does not seed defaults from NotFound combined with a defect or interruption", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const missing = PlatformError.systemError({
					_tag: "NotFound",
					module: "FileSystem",
					method: "readFile",
				});
				const cause = Cause.combine(
					Cause.combine(
						Cause.fail(missing),
						Cause.die(new Error("Read finalizer defect")),
					),
					Cause.interrupt(),
				);
				const stored = new TextEncoder().encode(
					JSON.stringify({
						sound: {
							...defaultSoundSettings,
							music: 37,
						},
						cheats: false,
						accent: "rose",
						lastPackageId: null,
					}),
				);
				let reads = 0;
				const preferences = yield* createFilesystemPreferencesFx({
					root: "/preferences",
				}).pipe(
					Effect.provideService(
						FileSystem.FileSystem,
						FileSystem.makeNoop({
							readFile: () =>
								Effect.suspend(() => {
									reads += 1;
									return reads === 1
										? Effect.failCause(cause)
										: Effect.succeed(stored);
								}),
						}),
					),
				);
				const exit = yield* Effect.exit(preferences.soundPreferences.readFx);
				expect(Exit.isFailure(exit)).toBe(true);
				if (!Exit.isFailure(exit)) throw new Error("Mixed NotFound seeded preferences");
				expect(exit.cause.reasons).toHaveLength(1);
				const fatal = exit.cause.reasons[0];
				if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
					throw new Error("Missing complete read Cause");
				expect(fatal.defect.reasons).toMatchObject(
					cause.reasons.map(({ annotations: _, ...reason }) => reason),
				);
				expect((yield* preferences.soundPreferences.readFx).music).toBe(37);
				expect(reads).toBe(2);
			}),
		).pipe(Effect.provide(NodeServices.layer)),
	);
});

it("retains rename and pending cleanup Causes while releasing the native lock for a fresh owner", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fileSystem = yield* FileSystem.FileSystem;
				const root = yield* fileSystem.makeTempDirectoryScoped({
					prefix: "serakki-preference-cause-",
				});
				const target = join(root, "preferences.json");
				const pending = `${target}.pending`;
				const initial = new TextEncoder().encode(
					JSON.stringify({
						sound: defaultSoundSettings,
						cheats: false,
						accent: "rose",
						lastPackageId: null,
					}),
				);
				yield* fileSystem.writeFile(target, initial);
				const renameError = PlatformError.systemError({
					_tag: "PermissionDenied",
					module: "FileSystem",
					method: "rename",
				});
				const cleanupCause = Cause.combine(
					Cause.combine(
						Cause.fail(
							PlatformError.systemError({
								_tag: "PermissionDenied",
								module: "FileSystem",
								method: "remove",
							}),
						),
						Cause.die(new Error("Cleanup defect")),
					),
					Cause.interrupt(),
				);
				let lowerClosed = false;
				const owner = yield* Scope.make();
				yield* Scope.addFinalizer(
					owner,
					Effect.sync(() => {
						lowerClosed = true;
					}),
				);
				const preferences = yield* createFilesystemPreferencesFx({
					root,
				}).pipe(
					Scope.provide(owner),
					Effect.provideService(FileSystem.FileSystem, {
						...fileSystem,
						rename: () => Effect.fail(renameError),
						remove: (path, options) =>
							String(path) === pending
								? Effect.failCause(cleanupCause)
								: fileSystem.remove(path, options),
					}),
				);
				return yield* Effect.gen(function* () {
					yield* preferences.soundPreferences.writeVolumeFx("music", 25);
					const exit = yield* Effect.exit(Scope.close(owner, Exit.void));
					expect(lowerClosed).toBe(true);
					expect(new TextDecoder().decode(yield* fileSystem.readFile(target))).toBe(
						new TextDecoder().decode(initial),
					);
					expect(
						PreferencesSchema.parse(
							JSON.parse(
								new TextDecoder().decode(yield* fileSystem.readFile(pending)),
							),
						).sound.music,
					).toBe(25);
					expect(Exit.isFailure(exit)).toBe(true);
					if (!Exit.isFailure(exit)) throw new Error("Cleanup Cause was lost");
					expect(exit.cause.reasons).toHaveLength(1);
					const fatal = exit.cause.reasons[0];
					if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
						throw new Error("Missing persistence Cause");
					expect(fatal.defect.reasons).toMatchObject([
						{
							_tag: "Fail",
							error: renameError,
						},
						{
							_tag: "Die",
							defect: expect.anything(),
						},
					]);
					const cleanup = fatal.defect.reasons[1];
					if (!Cause.isDieReason(cleanup) || !Cause.isCause(cleanup.defect))
						throw new Error("Missing complete cleanup Cause");
					expect(cleanup.defect.reasons).toMatchObject(
						cleanupCause.reasons.map(({ annotations: _, ...reason }) => reason),
					);
					expect(
						Exit.isFailure(
							yield* Effect.exit(
								preferences.soundPreferences.writeVolumeFx("music", 99),
							),
						),
					).toBe(true);
					yield* Effect.scoped(
						createFilesystemPreferencesFx({
							root,
						}).pipe(
							Effect.flatMap((fresh) =>
								fresh.soundPreferences.writeVolumeFx("music", 50),
							),
						),
					);
					expect(
						PreferencesSchema.parse(
							JSON.parse(
								new TextDecoder().decode(yield* fileSystem.readFile(target)),
							),
						).sound.music,
					).toBe(50);
					expect(yield* fileSystem.exists(pending)).toBe(false);
				}).pipe(Effect.ensuring(Scope.close(owner, Exit.void)));
			}),
		).pipe(Effect.provide(NodeServices.layer)),
	);
});
