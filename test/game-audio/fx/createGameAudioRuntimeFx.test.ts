// @vitest-environment jsdom

import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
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
							defaultPlaylistUid: "start",
							playlists: {
								start: {
									title: "Start",
									tracks: [
										"theme",
									],
								},
							},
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
								defaultPlaylistUid: "start",
								playlists: {
									start: {
										title: "Start",
										tracks: [
											"theme",
										],
									},
								},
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
					sound: {
						...sound,
						[channel]: 0,
					},
				}),
			);
			await Effect.runPromise(runtime.unlockFx);
			const music = harness.audios.find(({ src }) => src.endsWith("/theme"));
			const sfx = harness.audios.filter(({ preload }) => preload === "none");
			if (music === undefined) throw new Error("Expected a Music voice.");
			expect(sfx).toHaveLength(8);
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
			for (const voice of sfx) {
				expect(voice.load).not.toHaveBeenCalled();
				expect(voice.play).not.toHaveBeenCalled();
			}
			Effect.runSync(runtime.setSoundFx(sound));
			expect(getResourceUrlFn).not.toHaveBeenCalled();
			expect(sfx.every(({ play }) => play.mock.calls.length === 0)).toBe(true);
			expect(music.currentTime).toBe(37);
			expect(music.play).toHaveBeenCalledOnce();
			expect(music.pause).not.toHaveBeenCalled();
			await Effect.runPromise(runtime.playFx(cues));
			const playing = sfx.filter(({ play }) => play.mock.calls.length > 0);
			expect(playing).toHaveLength(1);
			const [voice] = playing;
			if (voice === undefined) throw new Error("Expected an unmuted SFX voice.");
			expect(voice.play).toHaveBeenCalledOnce();
			expect(voice.load).toHaveBeenCalledOnce();
			voice.dispatchEvent(new Event("ended"));
			Effect.runSync(
				runtime.setSoundFx({
					...sound,
					[channel]: 0,
				}),
			);
			await Effect.runPromise(runtime.playFx(cues));
			expect(getResourceUrlFn).toHaveBeenCalledExactlyOnceWith("cue");
			expect(sfx.filter(({ play }) => play.mock.calls.length > 0)).toEqual(playing);
			expect(voice.play).toHaveBeenCalledOnce();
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
				sound: {
					master: 100,
					music: 100,
					sfx: 100,
				},
			}),
		);
		await Effect.runPromise(runtime.unlockFx);

		const cue = {
			event: "job:started" as const,
			strength: 1,
		};
		await Effect.runPromise(
			runtime.playFx(
				Array.from(
					{
						length: 8,
					},
					() => cue,
				),
			),
		);
		const sfx = harness.audios.filter(({ preload }) => preload === "none");
		expect(sfx).toHaveLength(8);
		for (const voice of sfx) {
			expect(voice.src).toBe("serakki://resource/custom-job-start");
			expect(voice.play).toHaveBeenCalledOnce();
		}

		await Effect.runPromise(
			runtime.playFx([
				{
					...cue,
					strength: 2,
				},
			]),
		);
		expect(harness.audios.filter(({ preload }) => preload === "none")).toHaveLength(8);
		for (const voice of sfx) {
			expect(voice.play).toHaveBeenCalledOnce();
			expect(voice.load).toHaveBeenCalledOnce();
			expect(voice.pause).not.toHaveBeenCalled();
		}

		const released = sfx[3];
		if (released === undefined) throw new Error("Expected an occupied SFX voice.");
		released.dispatchEvent(new Event("ended"));
		await Effect.runPromise(
			runtime.playFx([
				cue,
			]),
		);
		for (const voice of sfx) {
			expect(voice.play).toHaveBeenCalledTimes(voice === released ? 2 : 1);
		}
		await Effect.runPromise(runtime.closeFx);
	});

	it("continues the random playlist when an incoming track ends during its crossfade", async () => {
		const harness = createGameAudioHarnessFn();
		const runtime = Effect.runSync(
			createGameAudioRuntimeFx({
				game: {
					config: {
						music: {
							defaultPlaylistUid: "start",
							playlists: {
								start: {
									title: "Start",
									tracks: [
										"theme-a",
										"theme-b",
									],
								},
							},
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
		"ignores an old playlist play %s after native errors reuse its Music slot",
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
								defaultPlaylistUid: "start",
								playlists: {
									start: {
										title: "Start",
										tracks: playlist,
									},
								},
							},
						},
						resources: playlist.map((uid) => ({
							uid,
							type: "music" as const,
						})),
						getResourceUrlFn: (id) => `serakki://resource/${id}`,
					},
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
