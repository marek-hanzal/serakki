// @vitest-environment jsdom

import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { afterEach, vi } from "vitest";
import { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import { createGameAudioHarnessFn } from "./createGameAudioRuntimeFx.test/fixture";

const setupFx = Effect.gen(function* () {
	const harness = createGameAudioHarnessFn();
	const audio = yield* Effect.acquireRelease(
		createGameAudioRuntimeFx({
			game: {
				config: {
					music: {
						defaultPlaylistUid: "start",

						playlists: {
							start: {
								title: "Start",
								tracks: [
									"global-a",
									"global-b",
								],
							},

							forest: {
								title: "Forest",
								tracks: [
									"forest-theme",
								],
							},
							cave: {
								title: "Cave",
								tracks: [
									"cave-theme",
								],
							},
							quiet: {
								title: "Quiet",
								tracks: [],
							},
						},
					},
				},
				resources: [
					"global-a",
					"global-b",
					"forest-theme",
					"cave-theme",
				].map((uid) => ({
					uid,
					type: "music",
				})),
				getResourceUrlFn: (uid) => `serakki://resource/${uid}`,
			},
			maximumSfxVoices: 0,
			sound: {
				master: 100,
				music: 100,
				sfx: 100,
			},
		}),
		(audio) => audio.closeFx.pipe(Effect.orDie),
	);
	yield* audio.unlockFx;
	yield* Effect.yieldNow;
	return {
		harness,
		audio,
	};
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it.effect(
	"uses the acquired Effect clock for fade cleanup while gain ramps retain WebAudio time",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const { harness, audio } = yield* setupFx;
				const first = harness.audios[0]!;
				const incoming = harness.audios[1]!;
				first.currentTime = 119;
				first.dispatchEvent(new Event("timeupdate"));
				yield* Effect.yieldNow;
				expect(incoming.play).toHaveBeenCalledOnce();
				expect(harness.gains[3]!.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(
					0,
					4,
				);
				expect(harness.gains[4]!.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(
					1,
					4,
				);
				yield* TestClock.adjust(1_999);
				expect(first.src).not.toBe("");
				yield* TestClock.adjust(1);
				expect(first.src).toBe("");
				expect(first.paused).toBe(true);
				expect(incoming.paused).toBe(false);
				expect(harness.context.currentTime).toBe(2);
				yield* audio.setPlaylistFx("forest");
				yield* Effect.yieldNow;
				expect(first.src).toBe("serakki://resource/forest-theme");
				expect(incoming.paused).toBe(false);
				yield* audio.setPlaylistFx("cave");
				yield* TestClock.adjust(2_000);
				expect(incoming.src).toBe("serakki://resource/cave-theme");
				yield* TestClock.adjust(2_000);
				incoming.currentTime = 37;
				const plays = incoming.play.mock.calls.length;
				yield* audio.setPlaylistFx("cave");
				expect(incoming.play).toHaveBeenCalledTimes(plays);
				expect(incoming.currentTime).toBe(37);
				yield* audio.setPlaylistFx("quiet");
				expect(incoming.paused).toBe(false);
				yield* TestClock.adjust(2_000);
				expect(incoming.src).toBe("");
				yield* audio.setPlaylistFx(undefined);
				yield* Effect.yieldNow;
				expect(harness.audios.every(({ src }) => src === "")).toBe(true);
				yield* audio.setPlaylistFx("start");
				yield* Effect.yieldNow;
				expect(first.src).toMatch(/global-[ab]$/);
				first.currentTime = 119;
				first.dispatchEvent(new Event("timeupdate"));
				yield* Effect.yieldNow;
				yield* audio.setPlaylistFx("forest");
				incoming.duration = 1;
				incoming.currentTime = 1;
				yield* TestClock.adjust(1_000);
				incoming.dispatchEvent(new Event("ended"));
				yield* Effect.yieldNow;
				expect(first.src).toBe("serakki://resource/forest-theme");
				first.currentTime = 41;
				const loadsAfterEnded = harness.audios.map(({ load }) => load.mock.calls.length);
				const playsAfterEnded = harness.audios.map(({ play }) => play.mock.calls.length);
				yield* audio.unlockFx;
				yield* Effect.yieldNow;
				expect(harness.audios.map(({ load }) => load.mock.calls.length)).toEqual(
					loadsAfterEnded,
				);
				expect(harness.audios.map(({ play }) => play.mock.calls.length)).toEqual(
					playsAfterEnded,
				);
				expect(first.currentTime).toBe(41);
			}),
		),
);

it.effect("closes without waiting for native play and ignores its late settlement", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const { harness, audio } = yield* setupFx;
			const incoming = harness.audios[1]!;
			let resolvePlayFn: () => void = () => undefined;
			incoming.play.mockImplementationOnce(
				() =>
					new Promise<void>((resolveFn) => {
						resolvePlayFn = resolveFn;
					}),
			);
			yield* audio.setPlaylistFx("forest");
			yield* Effect.yieldNow;
			expect(incoming.play).toHaveBeenCalledOnce();
			yield* audio.closeFx;
			expect(harness.close).toHaveBeenCalledOnce();
			const ramps = harness.gains.map(
				({ gain }) => gain.linearRampToValueAtTime.mock.calls.length,
			);
			resolvePlayFn();
			yield* Effect.yieldNow;
			yield* TestClock.adjust(2_000);
			expect(
				harness.gains.map(({ gain }) => gain.linearRampToValueAtTime.mock.calls.length),
			).toEqual(ramps);
			expect(incoming.src).toBe("");
		}),
	),
);
