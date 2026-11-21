// long-file: 335 lines; three createPackageAudioFx lease and supersession scenarios that share one installed-package fixture and the audio harness.
// @vitest-environment jsdom
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";

import { Deferred, Effect, Exit, Fiber, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { createPackageAudioFx } from "~/game-audio/fx/createPackageAudioFx";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createGameAudioHarnessFn } from "./createGameAudioRuntimeFx.test/fixture";

const AudioTestUids = {
	start: 7101,
	storyPlaylist: 7102,
	theme: 7201,
	storyTrack: 7202,
	cue: 7203,
} as const;
const U = AudioTestUids;

const fileFn = (packageId: string, empty = false): GameDirectoryStorage.InstalledFile => ({
	packageId,
	contentHash: "a".repeat(64),
	title: packageId,
	version: "1.0",
	serakki: SerakkiAppVersion,
	resourceSessionId: `${packageId}:resources`,
	source: "bundled",
	overridesBundled: false,
	config: compileGameConfigFn({
		...testGameDirectoryConfig,
		meta: {
			...testGameDirectoryConfig.meta,
			id: packageId,
		},
		music: {
			...(empty
				? {}
				: {
						defaultPlaylistUid: U.start,
					}),

			playlists: {
				[U.start]: {
					title: "Start",
					tracks: [
						U.theme,
					],
				},

				[U.storyPlaylist]: {
					title: "Story",
					tracks: [
						U.storyTrack,
					],
				},
			},
		},
		sfx: {
			events: {
				"job:started": U.cue,
			},
		},
	}),
	resources: [
		{
			uid: U.theme,
			type: "music",
			url: `https://audio.test/${packageId}/theme`,
		},
		{
			uid: U.storyTrack,
			type: "music",
			url: `https://audio.test/${packageId}/story`,
		},
		{
			uid: U.cue,
			type: "sfx",
			url: `https://audio.test/${packageId}/cue`,
		},
	],
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it("retains menu playback through same-package Game leases and rejects retired session controls", async () => {
	const native = createGameAudioHarnessFn();
	const registry = AtomRegistry.make();
	const scope = Effect.runSync(Scope.make());
	const readFx = vi.fn(() =>
		Effect.succeed([
			fileFn("default"),
		]),
	);
	const releaseFx = vi.fn(() => Effect.void);
	const playback = await Effect.runPromise(
		createPackageAudioFx().pipe(
			Effect.provideService(AtomRegistry.AtomRegistry, registry),
			Effect.provideService(Scope.Scope, scope),
			Effect.provideService(GameDirectoryStorage, {
				...UnusedGameDirectoryStorage,
				listFx: Effect.die("Music cannot scan or mutate player storage."),
				removeFx: () => Effect.die("Music cannot mutate player storage."),
				readFx,
				releaseResourcesFx: releaseFx,
			}),
		),
	);
	try {
		await Effect.runPromise(playback.selectFx("default"));
		await vi.waitFor(() => expect(native.audios.some((audio) => !audio.paused)).toBe(true));
		const music = native.audios.find((audio) => !audio.paused)!;
		music.currentTime = 31;
		const loaded = music.load.mock.calls.length;
		const identity = {
			packageId: "default",
			contentHash: "a".repeat(64),
		};
		const first = await Effect.runPromise(playback.acquireFx(identity));
		await Effect.runPromise(first.setPlaylistFx(U.start));
		await Effect.runPromise(first.unlockFx);
		await Effect.runPromise(
			first.playFx([
				{
					event: "job:started",
					strength: 1,
				},
			]),
		);
		await vi.waitFor(() =>
			expect(native.audios.some((audio) => audio.src.endsWith("/cue"))).toBe(true),
		);
		const second = await Effect.runPromise(playback.acquireFx(identity));
		expect(
			native.audios
				.filter((audio) => audio.preload === "none")
				.every((audio) => audio.paused),
		).toBe(true);
		expect(music.currentTime).toBe(31);
		expect(music.paused).toBe(false);
		expect(music.load).toHaveBeenCalledTimes(loaded);
		expect(releaseFx).not.toHaveBeenCalled();
		await Effect.runPromise(first.setPlaylistFx(U.storyPlaylist));
		await Effect.runPromise(
			second.playFx([
				{
					event: "job:started",
					strength: 1,
				},
			]),
		);
		await vi.waitFor(() =>
			expect(native.audios.some((audio) => audio.src.endsWith("/cue") && !audio.paused)).toBe(
				true,
			),
		);
		await Effect.runPromise(first.closeFx);
		expect(native.audios.some((audio) => audio.src.endsWith("/cue") && !audio.paused)).toBe(
			true,
		);
		await Effect.runPromise(second.setPlaylistFx(U.start));
		expect(native.createContext).toHaveBeenCalledOnce();
		expect(readFx).toHaveBeenCalledOnce();
		expect(native.audios.some((audio) => audio.src.endsWith("/story"))).toBe(false);
		await Effect.runPromise(second.setPlaylistFx(U.storyPlaylist));
		await vi.waitFor(() =>
			expect(
				native.audios.some((audio) => audio.src.endsWith("/story") && !audio.paused),
			).toBe(true),
		);
		await Effect.runPromise(second.closeFx);
		await Effect.runPromise(playback.selectFx("default"));
		expect(native.createContext).toHaveBeenCalledOnce();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		registry.dispose();
	}
	await vi.waitFor(() => expect(native.close).toHaveBeenCalledOnce());
	expect(releaseFx).toHaveBeenCalledExactlyOnceWith([
		"default:resources",
	]);
});

it("keeps silent selections harmless and applies live menu volume before retiring package media", async () => {
	const native = createGameAudioHarnessFn();
	const registry = AtomRegistry.make();
	registry.set(SoundSettingsAtom, {
		master: 0,
		music: 65,
		sfx: 40,
	});
	const scope = Effect.runSync(Scope.make());
	const releases: string[] = [];
	const playback = await Effect.runPromise(
		createPackageAudioFx().pipe(
			Effect.provideService(AtomRegistry.AtomRegistry, registry),
			Effect.provideService(Scope.Scope, scope),
			Effect.provideService(GameDirectoryStorage, {
				...UnusedGameDirectoryStorage,
				listFx: Effect.die("Unexpected catalog scan"),
				removeFx: () => Effect.die("Unexpected mutation"),
				readFx: (id) =>
					Effect.succeed([
						fileFn(id, id === "empty"),
					]),
				releaseResourcesFx: (ids) =>
					Effect.sync(() => {
						expect(native.close.mock.calls.length).toBeGreaterThan(releases.length);
						releases.push(...ids);
					}),
			}),
		),
	);
	try {
		await Effect.runPromise(playback.selectFx(null));
		expect(native.createContext).not.toHaveBeenCalled();
		await Effect.runPromise(playback.selectFx("empty"));
		expect(native.audios.every((audio) => audio.paused)).toBe(true);
		const requested = await Effect.runPromise(
			playback.acquireFx({
				packageId: "empty",
				contentHash: "a".repeat(64),
			}),
		);
		await Effect.runPromise(requested.setPlaylistFx(U.storyPlaylist));
		await Effect.runPromise(requested.unlockFx);
		await vi.waitFor(() =>
			expect(
				native.audios.some((audio) => audio.src.endsWith("/story") && !audio.paused),
			).toBe(true),
		);
		await Effect.runPromise(requested.closeFx);
		await Effect.runPromise(playback.selectFx("default"));
		await vi.waitFor(() => expect(native.audios.some((audio) => !audio.paused)).toBe(true));
		expect(
			native.gains.some(({ gain }) =>
				gain.setValueAtTime.mock.calls.some(([value]) => value === 0),
			),
		).toBe(true);
		registry.set(SoundSettingsAtom, {
			master: 80,
			music: 25,
			sfx: 40,
		});
		await vi.waitFor(() =>
			expect(
				native.gains.some(({ gain }) =>
					gain.setValueAtTime.mock.calls.some(([value]) => value === 0.25),
				),
			).toBe(true),
		);
		await Effect.runPromise(playback.selectFx(null));
		expect(native.audios.every((audio) => audio.paused)).toBe(true);
		expect(releases).toEqual([
			"empty:resources",
			"default:resources",
		]);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		registry.dispose();
	}
});

it("discards a slow superseded menu package before publishing the selected Game or Studio stop", async () => {
	const native = createGameAudioHarnessFn();
	const registry = AtomRegistry.make();
	const scope = Effect.runSync(Scope.make());
	const entered = Effect.runSync(Deferred.make<void>());
	const resume = Effect.runSync(Deferred.make<void>());
	const releases: string[] = [];
	const playback = await Effect.runPromise(
		createPackageAudioFx().pipe(
			Effect.provideService(AtomRegistry.AtomRegistry, registry),
			Effect.provideService(Scope.Scope, scope),
			Effect.provideService(GameDirectoryStorage, {
				...UnusedGameDirectoryStorage,
				listFx: Effect.die("Unexpected catalog scan"),
				removeFx: () => Effect.die("Unexpected mutation"),
				readFx: (id) =>
					id === "slow"
						? Effect.gen(function* () {
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(resume);
								return [
									fileFn(id),
								];
							})
						: Effect.succeed([
								fileFn(id),
							]),
				releaseResourcesFx: (ids) =>
					Effect.sync(() => {
						releases.push(...ids);
					}),
			}),
		),
	);
	try {
		const slow = Effect.runFork(playback.selectFx("slow"));
		await Effect.runPromise(Deferred.await(entered));
		const selected = Effect.runFork(
			playback.acquireFx({
				packageId: "chosen",
				contentHash: "a".repeat(64),
			}),
		);
		await Effect.runPromise(Deferred.succeed(resume, undefined));
		await Effect.runPromise(Fiber.await(slow));
		const lease = await Effect.runPromise(Fiber.join(selected));
		await Effect.runPromise(lease.unlockFx);
		await vi.waitFor(() =>
			expect(
				native.audios.some(
					(audio) => audio.src === "https://audio.test/chosen/theme" && !audio.paused,
				),
			).toBe(true),
		);
		expect(native.audios.some((audio) => audio.src.includes("/slow/"))).toBe(false);
		expect(releases).toContain("slow:resources");
		await Effect.runPromise(playback.selectFx(null));
		await Effect.runPromise(lease.unlockFx);
		expect(native.audios.every((audio) => audio.paused)).toBe(true);
		expect(releases).toContain("chosen:resources");
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		registry.dispose();
	}
});
