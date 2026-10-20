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
						playlist: [
							"global-a",
							"global-b",
						],
					},
				},
				resources: [
					"global-a",
					"global-b",
					"detail-b",
					"detail-c",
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
				const { harness } = yield* setupFx;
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
			}),
		),
);

it.effect(
	"retires pending metadata on replacement and joins its cleanup before closing AudioContext",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const { harness, audio } = yield* setupFx;
				yield* audio.requestDetailMusicFx("detail-b");
				const b = harness.audios[2]!;
				b.readyState = 0;
				const removeB = vi.spyOn(b, "removeEventListener");
				yield* Effect.yieldNow;
				yield* audio.requestDetailMusicFx("detail-c");
				const c = harness.audios[3]!;
				c.readyState = 0;
				const removeC = vi.spyOn(c, "removeEventListener");
				yield* Effect.yieldNow;
				expect(removeB).toHaveBeenCalledWith("loadedmetadata", expect.any(Function));
				b.readyState = 1;
				b.dispatchEvent(new Event("loadedmetadata"));
				expect(b.play).not.toHaveBeenCalled();
				yield* audio.closeFx;
				const metadataCleanup = removeC.mock.calls.findIndex(
					([type]) => type === "loadedmetadata",
				);
				expect(metadataCleanup).toBeGreaterThanOrEqual(0);
				expect(removeC.mock.invocationCallOrder[metadataCleanup]).toBeLessThan(
					harness.close.mock.invocationCallOrder[0]!,
				);
				c.readyState = 1;
				c.dispatchEvent(new Event("loadedmetadata"));
				yield* TestClock.adjust(2_000);
				expect(c.play).not.toHaveBeenCalled();
			}),
		),
);

it.effect("an interrupted detail fade cannot clear a slot reused by a newer request", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const { harness, audio } = yield* setupFx;
			const global = harness.audios[0]!;
			yield* audio.requestDetailMusicFx("detail-b");
			yield* Effect.yieldNow;
			const b = harness.audios[2]!;
			yield* TestClock.adjust(1_000);
			yield* audio.requestDetailMusicFx("detail-c");
			yield* Effect.yieldNow;
			yield* TestClock.adjust(500);
			yield* audio.requestDetailMusicFx("detail-b");
			yield* Effect.yieldNow;
			yield* TestClock.adjust(1_999);
			expect(b.src).toBe("serakki://resource/detail-b");
			expect(b.paused).toBe(false);
			expect(global.paused).toBe(false);
			yield* TestClock.adjust(1);
			expect(b.src).toBe("serakki://resource/detail-b");
			expect(b.paused).toBe(false);
			expect(global.paused).toBe(true);
		}),
	),
);

it.effect("closes without waiting for native play and ignores its late settlement", () =>
	Effect.scoped(
		Effect.gen(function* () {
			const { harness, audio } = yield* setupFx;
			yield* audio.requestDetailMusicFx("detail-b");
			const b = harness.audios[2]!;
			let resolvePlayFn: () => void = () => undefined;
			b.play.mockImplementationOnce(
				() =>
					new Promise<void>((resolveFn) => {
						resolvePlayFn = resolveFn;
					}),
			);
			yield* Effect.yieldNow;
			expect(b.play).toHaveBeenCalledOnce();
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
			expect(b.src).toBe("");
		}),
	),
);
