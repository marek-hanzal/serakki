import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vitest";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
const decodeFn = (bytes: Uint8Array) =>
	PreferencesSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));

it.effect(
	"loads once and coalesces accepted cross-field patches without persisting duplicates",
	() =>
		Effect.gen(function* () {
			const readFn = vi.fn(async () =>
				new TextEncoder().encode(
					JSON.stringify({
						sound: defaultSoundSettings,
						cheats: false,
						accent: "amber",
						lastPackageId: null,
					}),
				),
			);
			const saved: PreferencesSchema.Type[] = [];
			const preferences = yield* createPreferencesFx({
				readFx: Effect.tryPromise(readFn),
				writeFx: (bytes) =>
					Effect.sync(() => {
						saved.push(decodeFn(bytes));
					}),
			});
			expect(readFn).not.toHaveBeenCalled();
			yield* Effect.all(
				[
					preferences.soundPreferences.writeVolumeFx("music", 37),
					preferences.cheatPreferences.writeFx(true),
					preferences.simpleModePreferences.writeFx(true),
					preferences.graphicsPreferences.writeFx("shadows", false),
					preferences.graphicsPreferences.writeFx("advancedMaterials", false),
					preferences.gameLanguagePreferences.writeFx("cs"),
					preferences.cursorSizePreferences.writeFx(64),
					preferences.gameOnboardingPreferences.writeFx(true),
					preferences.launcherPreferences.writeLastPackageIdFx(" exact/\u0000\ud800 "),
				],
				{
					concurrency: "unbounded",
				},
			);
			expect(saved).toHaveLength(0);
			expect(yield* preferences.appearancePreferences.readAccentFx).toBe("amber");
			expect(yield* preferences.gameLanguagePreferences.readFx).toBe("cs");
			expect(yield* preferences.gameOnboardingPreferences.readFx).toBe(true);
			expect(yield* preferences.simpleModePreferences.readFx).toBe(true);
			const graphics = yield* preferences.graphicsPreferences.readFx;
			Reflect.set(graphics, "shadows", true);
			expect(yield* preferences.graphicsPreferences.readFx).toEqual({
				shadows: false,
				advancedMaterials: false,
			});
			const sound = yield* preferences.soundPreferences.readFx;
			Reflect.set(sound, "music", 99);
			expect((yield* preferences.soundPreferences.readFx).music).toBe(37);
			yield* TestClock.adjust(1000);
			expect(saved).toEqual([
				{
					sound: {
						...defaultSoundSettings,
						music: 37,
					},
					cheats: true,
					simpleMode: true,
					graphics: {
						shadows: false,
						advancedMaterials: false,
					},
					language: "cs",
					cursorSize: 64,
					tutorialSeen: true,
					accent: "amber",
					lastPackageId: " exact/\u0000\ud800 ",
				},
			]);
			yield* preferences.soundPreferences.writeVolumeFx("music", 37);
			yield* preferences.cheatPreferences.writeFx(true);
			yield* preferences.gameLanguagePreferences.writeFx("cs");
			yield* preferences.cursorSizePreferences.writeFx(64);
			yield* preferences.gameOnboardingPreferences.writeFx(true);
			yield* preferences.simpleModePreferences.writeFx(true);
			yield* preferences.graphicsPreferences.writeFx("shadows", false);
			yield* preferences.graphicsPreferences.writeFx("advancedMaterials", false);
			yield* TestClock.adjust(1000);
			expect(saved).toHaveLength(1);
			expect(readFn).toHaveBeenCalledTimes(1);
			yield* preferences.gameOnboardingPreferences.writeFx(false);
			expect(yield* preferences.gameOnboardingPreferences.readFx).toBe(false);
			yield* TestClock.adjust(1000);
			expect(saved).toHaveLength(2);
			expect(saved[1]?.tutorialSeen).toBe(false);
		}),
);

it.effect(
	"keeps memory readable during one PUT and never acknowledges newer pending changes with its old ACK",
	() =>
		Effect.gen(function* () {
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const saved: PreferencesSchema.Type[] = [];
			const preferences = yield* createPreferencesFx({
				readFx: Effect.succeed(null),
				writeFx: (bytes) =>
					Effect.gen(function* () {
						saved.push(decodeFn(bytes));
						if (saved.length === 1) {
							yield* Deferred.succeed(entered, undefined);
							yield* Deferred.await(release);
						}
					}),
			});
			yield* preferences.soundPreferences.writeVolumeFx("music", 25);
			const advancing = yield* Effect.forkChild(TestClock.adjust(1000));
			yield* Deferred.await(entered);
			yield* preferences.soundPreferences.writeVolumeFx("music", 37);
			yield* preferences.soundPreferences.writeVolumeFx("music", 50);
			yield* preferences.cheatPreferences.writeFx(true);
			expect((yield* preferences.soundPreferences.readFx).music).toBe(50);
			expect(yield* preferences.cheatPreferences.readFx).toBe(true);
			expect(saved).toHaveLength(1);
			yield* Deferred.succeed(release, undefined);
			yield* Fiber.join(advancing);
			yield* TestClock.adjust(1000);
			expect(saved.map(({ sound }) => sound.music)).toEqual([
				25,
				50,
			]);
			expect(saved[1]?.cheats).toBe(true);
		}),
);

it.effect("quietly retries only the latest accepted snapshot after failed persistence", () =>
	Effect.gen(function* () {
		const saved: PreferencesSchema.Type[] = [];
		let rejected = true;
		const preferences = yield* createPreferencesFx({
			readFx: Effect.succeed(null),
			writeFx: (bytes) =>
				Effect.suspend(() => {
					saved.push(decodeFn(bytes));
					return rejected ? Effect.fail(new Error("Storage offline")) : Effect.void;
				}),
		});
		yield* preferences.soundPreferences.writeVolumeFx("music", 25);
		yield* TestClock.adjust(1000);
		expect((yield* preferences.soundPreferences.readFx).music).toBe(25);
		yield* preferences.cheatPreferences.writeFx(true);
		yield* preferences.soundPreferences.writeVolumeFx("music", 37);
		rejected = false;
		yield* TestClock.adjust(4999);
		expect(saved).toHaveLength(1);
		yield* TestClock.adjust(1);
		expect(saved).toHaveLength(2);
		expect(saved[1]).toMatchObject({
			sound: {
				music: 37,
			},
			cheats: true,
		});
	}),
);

it.effect(
	"joins an admitted PUT on close, flushes the newest memory once and retires its writer",
	() =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const saved: PreferencesSchema.Type[] = [];
			const preferences = yield* createPreferencesFx({
				readFx: Effect.succeed(null),
				writeFx: (bytes) =>
					Effect.gen(function* () {
						saved.push(decodeFn(bytes));
						if (saved.length === 1) {
							yield* Deferred.succeed(entered, undefined);
							yield* Deferred.await(release);
						}
					}),
			}).pipe(Scope.provide(scope));
			yield* preferences.soundPreferences.writeVolumeFx("music", 25);
			const advancing = yield* Effect.forkChild(TestClock.adjust(1000));
			yield* Deferred.await(entered);
			yield* preferences.soundPreferences.writeVolumeFx("music", 50);
			const closing = yield* Effect.forkChild(Scope.close(scope, Exit.void));
			yield* Effect.yieldNow;
			expect(closing.pollUnsafe()).toBeUndefined();
			yield* Deferred.succeed(release, undefined);
			yield* Fiber.join(advancing);
			yield* Fiber.join(closing);
			yield* TestClock.adjust(10000);
			expect(saved.map(({ sound }) => sound.music)).toEqual([
				25,
				50,
			]);
			expect((yield* Effect.result(preferences.cheatPreferences.writeFx(true)))._tag).toBe(
				"Failure",
			);
		}),
);

it.effect(
	"preserves admission and validation before accepting memory or scheduling persistence",
	() =>
		Effect.gen(function* () {
			let admitted = true;
			const writeFn = vi.fn(() => Effect.void);
			const preferences = yield* createPreferencesFx({
				readFx: Effect.succeed(null),
				readyFx: Effect.suspend(() =>
					admitted ? Effect.void : Effect.fail(new Error("Account changed")),
				),
				writeFx: writeFn,
			});
			expect(
				(yield* Effect.result(
					preferences.launcherPreferences.writeLastPackageIdFx("x".repeat(16 * 1024)),
				))._tag,
			).toBe("Failure");
			expect(yield* preferences.soundPreferences.readFx).toEqual(defaultSoundSettings);
			expect(yield* preferences.launcherPreferences.readLastPackageIdFx).toBeNull();
			admitted = false;
			expect((yield* Effect.result(preferences.cheatPreferences.writeFx(false)))._tag).toBe(
				"Failure",
			);
			yield* TestClock.adjust(1000);
			expect(writeFn).not.toHaveBeenCalled();
		}),
);

it.effect(
	"retries failed and oversized initial reads without seeding memory or repairing malformed content",
	() =>
		Effect.gen(function* () {
			const readFn = vi
				.fn<() => Promise<Uint8Array | null>>()
				.mockRejectedValueOnce(new Error("Read failed"))
				.mockResolvedValueOnce(new Uint8Array(16 * 1024 + 1))
				.mockResolvedValueOnce(new TextEncoder().encode("not-json"));
			const writeFn = vi.fn(() => Effect.void);
			const preferences = yield* createPreferencesFx({
				readFx: Effect.tryPromise({
					try: readFn,
					catch: (cause) => cause,
				}),
				writeFx: writeFn,
			});
			expect((yield* Effect.result(preferences.cheatPreferences.readFx))._tag).toBe(
				"Failure",
			);
			expect((yield* Effect.result(preferences.cheatPreferences.readFx))._tag).toBe(
				"Failure",
			);
			expect(yield* preferences.cheatPreferences.readFx).toBe(false);
			yield* TestClock.adjust(1000);
			expect(readFn).toHaveBeenCalledTimes(3);
			expect(writeFn).not.toHaveBeenCalled();
		}),
);

it.effect(
	"drains an admitted initial patch on close while cancelled queued patches never enter memory",
	() =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const saved: PreferencesSchema.Type[] = [];
			const preferences = yield* createPreferencesFx({
				readFx: Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
					Effect.as(null),
				),
				writeFx: (bytes) =>
					Effect.sync(() => {
						saved.push(decodeFn(bytes));
					}),
			}).pipe(Scope.provide(scope));
			return yield* Effect.gen(function* () {
				const accepted = yield* Effect.forkChild(
					preferences.soundPreferences.writeVolumeFx("music", 25),
				);
				yield* Deferred.await(entered);
				const queued = yield* Effect.forkChild(preferences.cheatPreferences.writeFx(true));
				yield* Fiber.interrupt(queued);
				const closing = yield* Effect.forkChild(Scope.close(scope, Exit.void));
				yield* Effect.yieldNow;
				expect(closing.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(accepted);
				yield* Fiber.join(closing);
				expect(saved).toHaveLength(1);
				expect(saved[0]).toMatchObject({
					sound: {
						music: 25,
					},
					cheats: false,
				});
			}).pipe(
				Effect.ensuring(
					Deferred.succeed(release, undefined).pipe(
						Effect.andThen(Scope.close(scope, Exit.void)),
					),
				),
			);
		}),
);
