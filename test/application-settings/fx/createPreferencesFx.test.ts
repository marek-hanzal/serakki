import { Deferred, Effect, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";

const decodeFn = (bytes: Uint8Array) =>
	PreferencesSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));

it("skips unchanged loaded and confirmed preferences without another storage write", async () => {
	const snapshot = {
		sound: {
			master: 80,
			music: 25,
			sfx: 40,
		},
		cheats: true,
		accent: "amber",
		lastPackageId: "exact-package",
	};
	const writeFn = vi.fn(async () => undefined);
	const preferences = await Effect.runPromise(
		createPreferencesFx({
			readFx: Effect.succeed(new TextEncoder().encode(JSON.stringify(snapshot))),
			writeFx: () => Effect.tryPromise(writeFn),
		}),
	);
	await Effect.runPromise(
		Effect.all([
			preferences.soundPreferences.writeVolumeFx("music", 25),
			preferences.cheatPreferences.writeFx(true),
			preferences.appearancePreferences.writeAccentFx("amber"),
			preferences.launcherPreferences.writeLastPackageIdFx("exact-package"),
		]),
	);
	expect(writeFn).not.toHaveBeenCalled();
	await Effect.runPromise(preferences.soundPreferences.writeVolumeFx("music", 37));
	await Effect.runPromise(preferences.soundPreferences.writeVolumeFx("music", 37));
	expect(writeFn).toHaveBeenCalledTimes(1);
	expect((await Effect.runPromise(preferences.soundPreferences.readFx)).music).toBe(37);
});

it("loads once and serializes cross-field patches without losing neighbouring settings", async () => {
	const readFn = vi.fn(async () => null);
	const saved: Uint8Array[] = [];
	const preferences = await Effect.runPromise(
		createPreferencesFx({
			readFx: Effect.tryPromise(readFn),
			writeFx: (bytes) =>
				Effect.sync(() => {
					saved.push(bytes);
				}),
		}),
	);
	expect(readFn).not.toHaveBeenCalled();
	await Effect.runPromise(
		Effect.all(
			[
				preferences.soundPreferences.writeVolumeFx("music", 37),
				preferences.cheatPreferences.writeFx(true),
				preferences.appearancePreferences.writeAccentFx("amber"),
				preferences.launcherPreferences.writeLastPackageIdFx(" exact/\u0000\ud800 "),
			],
			{
				concurrency: "unbounded",
			},
		),
	);
	expect(readFn).toHaveBeenCalledTimes(1);
	expect(saved).toHaveLength(4);
	expect(decodeFn(saved[3])).toEqual({
		sound: {
			...defaultSoundSettings,
			music: 37,
		},
		cheats: true,
		accent: "amber",
		lastPackageId: " exact/\u0000\ud800 ",
	});
	const sound = await Effect.runPromise(preferences.soundPreferences.readFx);
	Reflect.set(sound, "music", 99);
	expect((await Effect.runPromise(preferences.soundPreferences.readFx)).music).toBe(37);
	expect(readFn).toHaveBeenCalledTimes(1);
});

it("settles interrupted writes before comparing queued duplicates and cancels queued work", async () => {
	const entered = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const saved: Uint8Array[] = [];
	const preferences = await Effect.runPromise(
		createPreferencesFx({
			readFx: Effect.succeed(null),
			writeFx: (bytes) =>
				Effect.gen(function* () {
					if (saved.length === 0) {
						yield* Deferred.succeed(entered, undefined);
						yield* Deferred.await(release);
					}
					saved.push(bytes);
				}),
		}),
	);
	const first = Effect.runFork(preferences.soundPreferences.writeVolumeFx("music", 25));
	await Effect.runPromise(Deferred.await(entered));
	const duplicate = Effect.runFork(preferences.soundPreferences.writeVolumeFx("music", 25));
	const second = Effect.runFork(preferences.cheatPreferences.writeFx(true));
	const cancelled = Effect.runFork(preferences.appearancePreferences.writeAccentFx("blue"));
	await Effect.runPromise(Fiber.interrupt(cancelled));
	const interruption = Effect.runPromise(Fiber.interrupt(first));
	expect(saved).toHaveLength(0);
	Effect.runSync(Deferred.succeed(release, undefined));
	await interruption;
	await Effect.runPromise(Fiber.join(duplicate));
	await Effect.runPromise(Fiber.join(second));
	expect(saved.map(decodeFn)).toEqual([
		{
			sound: {
				...defaultSoundSettings,
				music: 25,
			},
			cheats: false,
			accent: "rose",
			lastPackageId: null,
		},
		{
			sound: {
				...defaultSoundSettings,
				music: 25,
			},
			cheats: true,
			accent: "rose",
			lastPackageId: null,
		},
	]);
});

it("propagates a failed PUT without carrying that unconfirmed patch into a later write", async () => {
	const failure = new Error("Storage failed.");
	const writeFn = vi
		.fn<(_: Uint8Array) => Promise<void>>()
		.mockRejectedValueOnce(failure)
		.mockResolvedValue(undefined);
	const preferences = await Effect.runPromise(
		createPreferencesFx({
			readFx: Effect.succeed(null),
			writeFx: (bytes) =>
				Effect.tryPromise({
					try: () => writeFn(bytes),
					catch: (cause) => cause,
				}),
		}),
	);
	await expect(
		Effect.runPromise(preferences.soundPreferences.writeVolumeFx("music", 25)),
	).rejects.toMatchObject({
		_tag: "PreferenceError",
		cause: failure,
	});
	await Effect.runPromise(preferences.cheatPreferences.writeFx(true));
	expect(decodeFn(writeFn.mock.calls[1][0])).toMatchObject({
		sound: defaultSoundSettings,
		cheats: true,
	});
	expect(await Effect.runPromise(preferences.soundPreferences.readFx)).toEqual(
		defaultSoundSettings,
	);
	await Effect.runPromise(preferences.soundPreferences.writeVolumeFx("music", 25));
	await Effect.runPromise(preferences.soundPreferences.writeVolumeFx("music", 25));
	expect(writeFn).toHaveBeenCalledTimes(3);
	expect(decodeFn(writeFn.mock.calls[2][0]).sound.music).toBe(25);
});

it("still checks account admission before accepting an unchanged preference", async () => {
	const failure = new Error("Account changed.");
	let admitted = true;
	const writeFn = vi.fn(async () => undefined);
	const preferences = await Effect.runPromise(
		createPreferencesFx({
			readFx: Effect.succeed(null),
			readyFx: Effect.suspend(() => (admitted ? Effect.void : Effect.fail(failure))),
			writeFx: () => Effect.tryPromise(writeFn),
		}),
	);
	await Effect.runPromise(preferences.cheatPreferences.writeFx(true));
	admitted = false;
	await expect(
		Effect.runPromise(preferences.cheatPreferences.writeFx(true)),
	).rejects.toMatchObject({
		_tag: "PreferenceError",
		cause: failure,
	});
	expect(writeFn).toHaveBeenCalledTimes(1);
});

it("retries a failed initial read, while malformed content uses defaults without a repair write", async () => {
	const failure = new Error("Read failed.");
	const readFn = vi
		.fn<() => Promise<Uint8Array | null>>()
		.mockRejectedValueOnce(failure)
		.mockResolvedValue(new TextEncoder().encode("not-json"));
	const writeFn = vi.fn(async () => undefined);
	const preferences = await Effect.runPromise(
		createPreferencesFx({
			readFx: Effect.tryPromise({
				try: readFn,
				catch: (cause) => cause,
			}),
			writeFx: () => Effect.tryPromise(writeFn),
		}),
	);
	await expect(Effect.runPromise(preferences.cheatPreferences.readFx)).rejects.toMatchObject({
		_tag: "PreferenceError",
		cause: failure,
	});
	expect(await Effect.runPromise(preferences.cheatPreferences.readFx)).toBe(false);
	expect(await Effect.runPromise(preferences.soundPreferences.readFx)).toEqual(
		defaultSoundSettings,
	);
	expect(readFn).toHaveBeenCalledTimes(2);
	expect(writeFn).not.toHaveBeenCalled();
});

it("rejects oversized reads and writes before storage mutation and keeps the confirmed snapshot", async () => {
	const writeFn = vi.fn(async () => undefined);
	const createFx = (bytes: Uint8Array | null) =>
		createPreferencesFx({
			readFx: Effect.succeed(bytes),
			writeFx: () => Effect.tryPromise(writeFn),
		});
	const oversized = await Effect.runPromise(createFx(new Uint8Array(16 * 1024 + 1)));
	await expect(Effect.runPromise(oversized.cheatPreferences.readFx)).rejects.toMatchObject({
		_tag: "PreferenceError",
	});
	const preferences = await Effect.runPromise(createFx(null));
	await expect(
		Effect.runPromise(
			preferences.launcherPreferences.writeLastPackageIdFx("x".repeat(16 * 1024)),
		),
	).rejects.toMatchObject({
		_tag: "PreferenceError",
	});
	expect(writeFn).not.toHaveBeenCalled();
	expect(await Effect.runPromise(preferences.launcherPreferences.readLastPackageIdFx)).toBeNull();
	await Effect.runPromise(preferences.cheatPreferences.writeFx(true));
	expect(writeFn).toHaveBeenCalledTimes(1);
});
