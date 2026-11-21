import { Cause, Effect, Exit, FileSystem, PlatformError, Scope } from "effect";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createFilesystemPreferencesFx } from "~/settings/fx/createFilesystemPreferencesFx";
import { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import { defaultSoundSettings } from "~/settings/constant/defaultSoundSettings";
import * as NodeServices from "@effect/platform-node/NodeServices";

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
						lastPackageId: null,
					}),
				);
				let reads = 0;
				const preferences = yield* createFilesystemPreferencesFx({
					schema: PlayerPreferencesSchema,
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
				const exit = yield* Effect.exit(preferences.readFx);
				expect(Exit.isFailure(exit)).toBe(true);
				if (!Exit.isFailure(exit)) throw new Error("Mixed NotFound seeded preferences");
				expect(exit.cause.reasons).toHaveLength(1);
				const fatal = exit.cause.reasons[0];
				if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
					throw new Error("Missing complete read Cause");
				expect(fatal.defect.reasons).toMatchObject(
					cause.reasons.map(({ annotations: _, ...reason }) => reason),
				);
				expect((yield* preferences.readFx).sound.music).toBe(37);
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
					schema: PlayerPreferencesSchema,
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
					yield* preferences.updateFx({
						sound: {
							music: 25,
						},
					});
					const exit = yield* Effect.exit(Scope.close(owner, Exit.void));
					expect(lowerClosed).toBe(true);
					expect(new TextDecoder().decode(yield* fileSystem.readFile(target))).toBe(
						new TextDecoder().decode(initial),
					);
					expect(
						PlayerPreferencesSchema.parse(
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
							_tag: "Die",
							defect: renameError,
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
								preferences.updateFx({
									sound: {
										music: 99,
									},
								}),
							),
						),
					).toBe(true);
					yield* Effect.scoped(
						createFilesystemPreferencesFx({
							schema: PlayerPreferencesSchema,
							root,
						}).pipe(
							Effect.flatMap((fresh) =>
								fresh.updateFx({
									sound: {
										music: 50,
									},
								}),
							),
						),
					);
					expect(
						PlayerPreferencesSchema.parse(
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
