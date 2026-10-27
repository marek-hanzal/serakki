// @vitest-environment jsdom

import { Effect, Random } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { createGameAudioHarnessFn } from "./createGameAudioRuntimeFx.test/fixture";

import { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("createGameAudioRuntimeFx", () => {
	it("streams selected Music after unlock and retires its native context", async () => {
		const harness = createGameAudioHarnessFn();
		const runtime = Effect.runSync(
			createGameAudioRuntimeFx({
				game: {
					config: {
						music: {
							playlist: [
								"theme",
							],
						},
					},
					resources: [
						{
							uid: "theme",
							type: "music",
						},
						{
							uid: "item-theme",
							type: "music",
						},
					],
					getResourceUrlFn: (id) => `serakki://resource/${id}`,
				},
				maximumSfxVoices: 0,
				sound: {
					master: 80,
					music: 50,
					sfx: 25,
				},
			}),
		);

		expect(harness.createContext).not.toHaveBeenCalled();
		await Effect.runPromise(runtime.prepareFx);
		expect(harness.audios.every(({ play }) => play.mock.calls.length === 0)).toBe(true);
		const firstVoice = harness.audios[0]!;
		firstVoice.play.mockRejectedValueOnce(
			new DOMException("User activation required", "NotAllowedError"),
		);
		await Effect.runPromise(runtime.unlockFx);
		await vi.waitFor(() => expect(firstVoice.play).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(firstVoice.src).toBe(""));

		await Effect.runPromise(runtime.unlockFx);
		expect(harness.resume).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(firstVoice.play).toHaveBeenCalledTimes(2));
		expect(harness.audios.some(({ src }) => src === "serakki://resource/theme")).toBe(true);
		expect(harness.audios.some(({ src }) => src === "serakki://resource/item-theme")).toBe(
			false,
		);

		await Effect.runPromise(runtime.closeFx);
		expect(harness.close).toHaveBeenCalledOnce();
	});

	it.each([
		"master",
	] as const)(
		"skips muted %s SFX without restarting music or replaying skipped cues",
		async (channel) => {
			const harness = createGameAudioHarnessFn();
			const getResourceUrlFn = vi.fn((id: string) => `serakki://resource/${id}`);
			const sound = {
				master: 100,
				music: 100,
				sfx: 100,
			};
			const runtime = Effect.runSync(
				createGameAudioRuntimeFx({
					game: {
						config: {
							music: {
								playlist: [
									"theme",
								],
							},
							sfx: {
								events: {
									"job:started": "cue",
								},
							},
						},
						resources: [
							{
								uid: "theme",
								type: "music",
							},
							{
								uid: "cue",
								type: "sfx",
							},
						],
						getResourceUrlFn,
					},
					maximumSfxVoices: 1,
					sound: {
						...sound,
						[channel]: 0,
					},
				}),
			);
			await Effect.runPromise(runtime.unlockFx);
			const music = harness.audios.find(({ src }) => src.endsWith("/theme"));
			const sfx = harness.audios.find(({ preload }) => preload === "none");
			if (music === undefined || sfx === undefined)
				throw new Error("Expected music and SFX voices.");
			music.currentTime = 37;
			music.pause.mockClear();
			getResourceUrlFn.mockClear();
			const cues = [
				{
					event: "job:started" as const,
					strength: 1,
				},
			];
			await Effect.runPromise(runtime.playFx(cues));
			expect(getResourceUrlFn).not.toHaveBeenCalled();
			expect(sfx.load).not.toHaveBeenCalled();
			expect(sfx.play).not.toHaveBeenCalled();
			Effect.runSync(runtime.setSoundFx(sound));
			expect(sfx.play).not.toHaveBeenCalled();
			expect(music.currentTime).toBe(37);
			expect(music.play).toHaveBeenCalledOnce();
			expect(music.pause).not.toHaveBeenCalled();
			await Effect.runPromise(runtime.playFx(cues));
			expect(sfx.play).toHaveBeenCalledOnce();
			expect(sfx.load).toHaveBeenCalledOnce();
			sfx.dispatchEvent(new Event("ended"));
			Effect.runSync(
				runtime.setSoundFx({
					...sound,
					[channel]: 0,
				}),
			);
			await Effect.runPromise(runtime.playFx(cues));
			expect(sfx.play).toHaveBeenCalledOnce();
			await Effect.runPromise(runtime.closeFx);
		},
	);

	it("streams packaged SFX through a fixed voice pool", async () => {
		const harness = createGameAudioHarnessFn();
		const runtime = Effect.runSync(
			createGameAudioRuntimeFx({
				game: {
					config: {
						sfx: {
							events: {
								"job:started": "custom-job-start",
							},
						},
					},
					resources: [
						{
							uid: "custom-job-start",
							type: "sfx",
						},
					],
					getResourceUrlFn: (id) => `serakki://resource/${id}`,
				},
				maximumSfxVoices: 1,
				sound: {
					master: 100,
					music: 100,
					sfx: 100,
				},
			}),
		);
		await Effect.runPromise(runtime.unlockFx);

		await Effect.runPromise(
			runtime.playFx([
				{
					event: "job:started",
					strength: 1,
				},
				{
					event: "job:started",
					strength: 2,
				},
			]),
		);
		const sfx = harness.audios.find(({ preload }) => preload === "none");
		if (sfx === undefined) throw new Error("Expected one streamed SFX voice.");
		expect(sfx.src).toBe("serakki://resource/custom-job-start");
		expect(sfx.play).toHaveBeenCalledOnce();

		await Effect.runPromise(
			runtime.playFx([
				{
					event: "job:started",
					strength: 1,
				},
			]),
		);
		expect(sfx.play).toHaveBeenCalledOnce();

		sfx.dispatchEvent(new Event("ended"));
		await Effect.runPromise(
			runtime.playFx([
				{
					event: "job:started",
					strength: 1,
				},
			]),
		);
		expect(sfx.play).toHaveBeenCalledTimes(2);
		await Effect.runPromise(runtime.closeFx);
	});

	it("continues the random playlist when an incoming track ends during its crossfade", async () => {
		const harness = createGameAudioHarnessFn();
		const runtime = Effect.runSync(
			createGameAudioRuntimeFx({
				game: {
					config: {
						music: {
							playlist: [
								"theme-a",
								"theme-b",
							],
						},
					},
					resources: [
						{
							uid: "theme-a",
							type: "music",
						},
						{
							uid: "theme-b",
							type: "music",
						},
					],
					getResourceUrlFn: (id) => `serakki://resource/${id}`,
				},
				maximumSfxVoices: 0,
				sound: {
					master: 100,
					music: 100,
					sfx: 100,
				},
			}),
		);
		await Effect.runPromise(runtime.unlockFx);
		const first = harness.audios.find(({ play }) => play.mock.calls.length === 1);
		if (first === undefined) throw new Error("Expected the first Music slot.");
		await Promise.resolve();
		first.currentTime = 119;
		first.dispatchEvent(new Event("timeupdate"));
		await Promise.resolve();
		const incoming = harness.audios.find(
			(audio) => audio !== first && audio.play.mock.calls.length === 1,
		);
		if (incoming === undefined) throw new Error("Expected the incoming Music slot.");

		incoming.dispatchEvent(new Event("ended"));
		await Promise.resolve();

		expect(harness.audios.reduce((sum, { play }) => sum + play.mock.calls.length, 0)).toBe(3);
		await Effect.runPromise(runtime.closeFx);
	});

	it.each([
		"resolve",
		"reject",
	] as const)(
		"ignores an old global play %s after native errors reuse its Music slot",
		async (settlement) => {
			vi.useFakeTimers();
			const harness = createGameAudioHarnessFn();
			const playlist = [
				"theme-a",
				"theme-b",
				"theme-c",
				"theme-d",
			];
			const runtime = Effect.runSync(
				createGameAudioRuntimeFx({
					game: {
						config: {
							music: {
								playlist,
							},
						},
						resources: playlist.map((uid) => ({
							uid,
							type: "music" as const,
						})),
						getResourceUrlFn: (id) => `serakki://resource/${id}`,
					},
					maximumSfxVoices: 0,
					sound: {
						master: 100,
						music: 100,
						sfx: 100,
					},
				}),
			);
			await Effect.runPromise(runtime.unlockFx);
			await vi.advanceTimersByTimeAsync(0);
			const first = harness.audios[0]!;
			const incoming = harness.audios[1]!;
			let resolveOldFn: () => void = () => undefined;
			let rejectOldFn: (error: Error) => void = () => undefined;
			incoming.play.mockImplementationOnce(
				() =>
					new Promise<void>((resolveFn, rejectFn) => {
						resolveOldFn = resolveFn;
						rejectOldFn = rejectFn;
					}),
			);
			first.currentTime = 119;
			first.dispatchEvent(new Event("timeupdate"));
			await vi.advanceTimersByTimeAsync(0);
			incoming.dispatchEvent(new Event("error"));
			await vi.advanceTimersByTimeAsync(0);
			first.dispatchEvent(new Event("error"));
			await vi.advanceTimersByTimeAsync(0);
			const currentSrc = incoming.src;
			expect(currentSrc).not.toBe("");
			const playCount = harness.audios.reduce(
				(sum, { play }) => sum + play.mock.calls.length,
				0,
			);
			const rampCounts = harness.gains.map(
				({ gain }) => gain.linearRampToValueAtTime.mock.calls.length,
			);
			if (settlement === "resolve") resolveOldFn();
			else rejectOldFn(new Error("Old playback rejected"));
			await Promise.resolve();
			expect(harness.audios.reduce((sum, { play }) => sum + play.mock.calls.length, 0)).toBe(
				playCount,
			);
			expect(
				harness.gains.map(({ gain }) => gain.linearRampToValueAtTime.mock.calls.length),
			).toEqual(rampCounts);
			await vi.advanceTimersByTimeAsync(2_000);
			expect(incoming.src).toBe(currentSrc);
			expect(incoming.paused).toBe(false);
			await Effect.runPromise(runtime.closeFx);
		},
	);
});

describe("item detail music", () => {
	const setupFn = async () => {
		vi.useFakeTimers();
		const harness = createGameAudioHarnessFn();
		const runtime = Effect.runSync(
			createGameAudioRuntimeFx({
				game: {
					config: {
						music: {
							playlist: [
								"global",
							],
							playlists: {
								forest: {
									title: "Forest",
									tracks: [
										"forest-theme",
									],
								},
							},
						},
					},
					resources: [
						"global",
						"forest-theme",
						"detail-b",
						"detail-c",
					].map((uid) => ({
						uid,
						type: "music" as const,
					})),
					getResourceUrlFn: (id) => `serakki://resource/${id}`,
				},
				maximumSfxVoices: 0,
				sound: {
					master: 100,
					music: 100,
					sfx: 100,
				},
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.25,
						0.75,
						0.5,
						0.25,
					]),
				),
			),
		);
		await Effect.runPromise(runtime.unlockFx);
		return {
			harness,
			runtime,
		};
	};

	it("retains the global position across B to C and resumes it when the next detail has no music", async () => {
		const { harness, runtime } = await setupFn();
		const global = harness.audios.find((audio) => audio.src.endsWith("/global"))!;
		global.currentTime = 43;
		Effect.runSync(runtime.requestDetailMusicFx("detail-b"));
		await Promise.resolve();
		await vi.advanceTimersByTimeAsync(2000);
		expect(global.paused).toBe(true);
		const b = harness.audios.find((audio) => audio.src.endsWith("/detail-b"))!;
		Effect.runSync(runtime.requestDetailMusicFx("detail-b"));
		expect(b.play).toHaveBeenCalledOnce();
		Effect.runSync(runtime.requestDetailMusicFx("detail-c"));
		await Promise.resolve();
		expect(global.play).toHaveBeenCalledOnce();
		expect(
			harness.audios.some((audio) => audio.src.endsWith("/detail-c") && !audio.paused),
		).toBe(true);
		await vi.advanceTimersByTimeAsync(2000);
		Effect.runSync(runtime.requestDetailMusicFx(undefined));
		await Promise.resolve();
		expect(global.currentTime).toBe(43);
		expect(global.play).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(2000);
		expect(harness.audios.filter((audio) => !audio.paused)).toEqual([
			global,
		]);
		for (const rejection of [
			false,
			true,
		]) {
			Effect.runSync(runtime.setPlaylistFx(undefined));
			await vi.advanceTimersByTimeAsync(2_000);
			Effect.runSync(runtime.requestDetailMusicFx("detail-b"));
			await vi.advanceTimersByTimeAsync(2_000);
			const previous = harness.audios.find(({ src }) => src.endsWith("/global"))!;
			let settleFn: () => void = () => undefined;
			previous.play.mockImplementationOnce(
				() =>
					new Promise<void>((resolve, reject) => {
						settleFn = () =>
							rejection ? reject(new Error("Retired resume")) : resolve();
					}),
			);
			Effect.runSync(runtime.requestDetailMusicFx(undefined));
			Effect.runSync(runtime.setPlaylistFx("forest"));
			await vi.advanceTimersByTimeAsync(2_000);
			const ramps = harness.gains.map(
				({ gain }) => gain.linearRampToValueAtTime.mock.calls.length,
			);
			const plays = harness.audios.map(({ play }) => play.mock.calls.length);
			settleFn();
			await vi.advanceTimersByTimeAsync(0);
			expect(
				harness.gains.map(({ gain }) => gain.linearRampToValueAtTime.mock.calls.length),
			).toEqual(ramps);
			expect(harness.audios.map(({ play }) => play.mock.calls.length)).toEqual(plays);
			expect(
				harness.audios.some(({ src, paused }) => src.endsWith("forest-theme") && !paused),
			).toBe(true);
		}
		await Effect.runPromise(runtime.closeFx);
	});

	it("repeats the requested excerpt in another voice without advancing the global playlist", async () => {
		const { harness, runtime } = await setupFn();
		Effect.runSync(runtime.requestDetailMusicFx("detail-b"));
		await Promise.resolve();
		await vi.advanceTimersByTimeAsync(2000);
		const b = harness.audios.find((audio) => audio.src.endsWith("/detail-b"))!;
		b.currentTime = 119;
		b.dispatchEvent(new Event("timeupdate"));
		await Promise.resolve();
		const repeat = harness.audios.find(
			(audio) => audio !== b && audio.src.endsWith("/detail-b"),
		)!;
		expect(repeat).toBeDefined();
		expect(repeat.play).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(2000);
		expect(b.paused).toBe(true);
		expect(
			harness.audios.find((audio) => audio.src.endsWith("/global"))?.play,
		).toHaveBeenCalledOnce();
		await Effect.runPromise(runtime.closeFx);
	});

	it("ignores stale metadata after leaving a detail and isolates playback failure", async () => {
		const { harness, runtime } = await setupFn();
		Effect.runSync(runtime.requestDetailMusicFx("detail-b"));
		await Promise.resolve();
		await vi.advanceTimersByTimeAsync(2000);
		const b = harness.audios.find((audio) => audio.src.endsWith("/detail-b"))!;
		const spare = harness.audios.find((audio, index) => index >= 2 && audio !== b)!;
		spare.readyState = 0;
		Effect.runSync(runtime.requestDetailMusicFx("detail-c"));
		Effect.runSync(runtime.requestDetailMusicFx(undefined));
		spare.dispatchEvent(new Event("loadedmetadata"));
		await Promise.resolve();
		expect(spare.play).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2000);
		spare.readyState = 1;
		b.readyState = 1;
		b.play.mockRejectedValueOnce(new Error("decode failure"));
		Effect.runSync(runtime.requestDetailMusicFx("detail-b"));
		await Promise.resolve();
		await vi.advanceTimersByTimeAsync(2000);
		expect(harness.audios.find((audio) => audio.src.endsWith("/global"))?.paused).toBe(false);
		await Effect.runPromise(runtime.closeFx);
	});
});
