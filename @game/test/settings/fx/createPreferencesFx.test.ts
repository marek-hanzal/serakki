// long-file: 413 lines; the core createPreferencesFx persistence scenarios; admission and cause cases live in sibling files.
import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vitest";
import { createPreferencesFx } from "~/settings/fx/createPreferencesFx";
import { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import { defaultSoundSettings } from "~/settings/constant/defaultSoundSettings";
const decodeFn = (bytes: Uint8Array) =>
	PlayerPreferencesSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));

it.effect(
	"loads once and coalesces accepted cross-field patches without persisting duplicates",
	() =>
		Effect.gen(function* () {
			const readFn = vi.fn(async () =>
				new TextEncoder().encode(
					JSON.stringify({
						sound: defaultSoundSettings,
						cheats: false,
						lastPackageId: null,
					}),
				),
			);
			const saved: PlayerPreferencesSchema.Type[] = [];
			const preferences = yield* createPreferencesFx({
				schema: PlayerPreferencesSchema,
				readFx: Effect.tryPromise(readFn),
				writeFx: (bytes) =>
					Effect.sync(() => {
						saved.push(decodeFn(bytes));
					}),
			});
			expect(readFn).not.toHaveBeenCalled();
			yield* Effect.all(
				[
					preferences.updateFx({
						sound: {
							music: 37,
						},
					}),
					preferences.updateFx({
						cheats: true,
					}),
					preferences.updateFx({
						simpleMode: true,
					}),
					preferences.updateFx({
						graphics: {
							shadows: false,
						},
					}),
					preferences.updateFx({
						graphics: {
							advancedMaterials: false,
						},
					}),
					preferences.updateFx({
						language: "cs",
					}),
					preferences.updateFx({
						cursorSize: 64,
					}),
					preferences.updateFx({
						tutorialSeen: true,
					}),
					preferences.updateFx({
						lastPackageId: " exact/\u0000\ud800 ",
					}),
				],
				{
					concurrency: "unbounded",
				},
			);
			expect(saved).toHaveLength(0);
			expect((yield* preferences.readFx).language).toBe("cs");
			expect((yield* preferences.readFx).tutorialSeen).toBe(true);
			expect((yield* preferences.readFx).simpleMode).toBe(true);
			const graphics = (yield* preferences.readFx).graphics;
			Reflect.set(graphics, "shadows", true);
			expect((yield* preferences.readFx).graphics).toEqual({
				shadows: false,
				advancedMaterials: false,
			});
			const sound = (yield* preferences.readFx).sound;
			Reflect.set(sound, "music", 99);
			expect((yield* preferences.readFx).sound.music).toBe(37);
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
					lastPackageId: " exact/\u0000\ud800 ",
					windowMode: "default",
				},
			]);
			yield* preferences.updateFx({
				sound: {
					music: 37,
				},
			});
			yield* preferences.updateFx({
				cheats: true,
			});
			yield* preferences.updateFx({
				language: "cs",
			});
			yield* preferences.updateFx({
				cursorSize: 64,
			});
			yield* preferences.updateFx({
				tutorialSeen: true,
			});
			yield* preferences.updateFx({
				simpleMode: true,
			});
			yield* preferences.updateFx({
				graphics: {
					shadows: false,
				},
			});
			yield* preferences.updateFx({
				graphics: {
					advancedMaterials: false,
				},
			});
			yield* TestClock.adjust(1000);
			expect(saved).toHaveLength(1);
			expect(readFn).toHaveBeenCalledTimes(1);
			yield* preferences.updateFx({
				tutorialSeen: false,
			});
			expect((yield* preferences.readFx).tutorialSeen).toBe(false);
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
			const saved: PlayerPreferencesSchema.Type[] = [];
			const preferences = yield* createPreferencesFx({
				schema: PlayerPreferencesSchema,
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
			yield* preferences.updateFx({
				sound: {
					music: 25,
				},
			});
			const advancing = yield* Effect.forkChild(TestClock.adjust(1000));
			yield* Deferred.await(entered);
			yield* preferences.updateFx({
				sound: {
					music: 37,
				},
			});
			yield* preferences.updateFx({
				sound: {
					music: 50,
				},
			});
			yield* preferences.updateFx({
				cheats: true,
			});
			expect((yield* preferences.readFx).sound.music).toBe(50);
			expect((yield* preferences.readFx).cheats).toBe(true);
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
		const saved: PlayerPreferencesSchema.Type[] = [];
		let rejected = true;
		const preferences = yield* createPreferencesFx({
			schema: PlayerPreferencesSchema,
			readFx: Effect.succeed(null),
			writeFx: (bytes) =>
				Effect.suspend(() => {
					saved.push(decodeFn(bytes));
					return rejected ? Effect.fail(new Error("Storage offline")) : Effect.void;
				}),
		});
		yield* preferences.updateFx({
			sound: {
				music: 25,
			},
		});
		yield* TestClock.adjust(1000);
		expect((yield* preferences.readFx).sound.music).toBe(25);
		yield* preferences.updateFx({
			cheats: true,
		});
		yield* preferences.updateFx({
			sound: {
				music: 37,
			},
		});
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
			const saved: PlayerPreferencesSchema.Type[] = [];
			const preferences = yield* createPreferencesFx({
				schema: PlayerPreferencesSchema,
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
			yield* preferences.updateFx({
				sound: {
					music: 25,
				},
			});
			const advancing = yield* Effect.forkChild(TestClock.adjust(1000));
			yield* Deferred.await(entered);
			yield* preferences.updateFx({
				sound: {
					music: 50,
				},
			});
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
			expect(
				(yield* Effect.result(
					preferences.updateFx({
						cheats: true,
					}),
				))._tag,
			).toBe("Failure");
		}),
);

// The owner is the only validation of an untrusted transport patch.
it.effect(
	"rejects an oversized or foreign patch before accepting memory or scheduling persistence",
	() =>
		Effect.gen(function* () {
			const writeFn = vi.fn(() => Effect.void);
			const preferences = yield* createPreferencesFx({
				schema: PlayerPreferencesSchema,
				readFx: Effect.succeed(null),
				writeFx: writeFn,
			});
			for (const patch of [
				{
					lastPackageId: "x".repeat(16 * 1024),
				},
				{
					unknown: true,
				},
				{
					sound: {
						bass: 5,
					},
				},
			])
				expect((yield* Effect.result(preferences.updateFx(patch)))._tag).toBe("Failure");
			expect((yield* preferences.readFx).sound).toEqual(defaultSoundSettings);
			expect((yield* preferences.readFx).lastPackageId).toBeNull();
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
				schema: PlayerPreferencesSchema,
				readFx: Effect.tryPromise({
					try: readFn,
					catch: (cause) => cause,
				}),
				writeFx: writeFn,
			});
			expect((yield* Effect.result(preferences.readFx))._tag).toBe("Failure");
			expect((yield* Effect.result(preferences.readFx))._tag).toBe("Failure");
			expect((yield* preferences.readFx).cheats).toBe(false);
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
			const saved: PlayerPreferencesSchema.Type[] = [];
			const preferences = yield* createPreferencesFx({
				schema: PlayerPreferencesSchema,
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
					preferences.updateFx({
						sound: {
							music: 25,
						},
					}),
				);
				yield* Deferred.await(entered);
				const queued = yield* Effect.forkChild(
					preferences.updateFx({
						cheats: true,
					}),
				);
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
