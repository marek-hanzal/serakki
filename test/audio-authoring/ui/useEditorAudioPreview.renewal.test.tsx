// @vitest-environment jsdom

import { Clock, Effect } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { createSignedAccessFx } from "~/signed-access/fx/createSignedAccessFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { AudioStub } from "./useEditorAudioPreview.test/AudioStub";
import {
	preview,
	playFn,
	publishResourcesFn,
	renderFn,
	resourceFn,
	setMediaUrlFn,
	unmountFn,
	urlFn,
} from "./useEditorAudioPreview.test/fixture";

const signedSourceFn = (delayedRequest = 2) => {
	let nowMs = 1_000_000;
	let requests = 0;
	let interrupted = false;
	let releaseFn: () => void = () => undefined;
	const release = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	const clock = Effect.runSync(Clock.Clock);
	const access = Effect.runSync(
		createSignedAccessFx({
			keyFn: (key: string) => key,
			acquireFx: (keys) =>
				Effect.gen(function* () {
					requests += 1;
					if (requests === delayedRequest)
						yield* Effect.promise(() => release).pipe(
							Effect.onInterrupt(() =>
								Effect.sync(() => {
									interrupted = true;
								}),
							),
						);
					return keys.map(() => ({
						expiresAt: Math.floor(nowMs / 1000) + 3600,
						url: `https://cdn.test/account/track-${requests}.ogg`,
					}));
				}),
		}).pipe(
			Effect.provideService(Clock.Clock, {
				currentTimeMillis: Effect.sync(() => nowMs),
				currentTimeMillisUnsafe: () => nowMs,
				currentTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
				currentTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
				monotonicTimeNanos: clock.monotonicTimeNanos,
				monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
				sleep: (duration) => clock.sleep(duration),
			}),
		),
	);
	const url: MediaUrl = {
		key: "account:preview-project:track@1",
		useFx: (consumeFx) =>
			access.useFx("account", (grant) => consumeFx(grant.url), {
				retryRead: true,
			}),
	};
	return {
		url,
		releaseFn,
		expireFn: () => {
			nowMs += 3_600_001;
		},
		requestsFn: () => requests,
		interruptedFn: () => interrupted,
	};
};

const failReadFn = (audio: AudioStub) => {
	audio.error = {
		code: 2,
		message: "Expired source.",
	};
	audio.dispatchEvent(new Event("error"));
};

it("keeps one preview through expired grants and preserves its pause, seek and later resume intent", async () => {
	const source = signedSourceFn();
	setMediaUrlFn("track", source.url);
	await renderFn();
	const audio = await playFn();
	await vi.waitFor(() => expect(audio.play).toHaveBeenCalledTimes(1));
	await act(async () => {
		audio.duration = 20;
		audio.currentTime = 4;
		audio.dispatchEvent(new Event("loadedmetadata"));
		source.expireFn();
		failReadFn(audio);
	});
	await vi.waitFor(() => expect(source.requestsFn()).toBe(2));
	expect(preview.playbackError).toBeUndefined();
	await act(async () => {
		preview.togglePlaybackFn("track");
		preview.seekPlaybackFn("track", 0.75);
		preview.setVolumeFn(35);
		source.releaseFn();
	});
	await vi.waitFor(() => expect(audio.src).toContain("track-2.ogg"));
	await act(async () => audio.dispatchEvent(new Event("loadedmetadata")));
	expect(audio.currentTime).toBe(15);
	expect(preview.playbackProgress).toBe(0.75);
	expect(preview.playing).toBe(false);
	expect(audio.play).toHaveBeenCalledTimes(1);
	await act(async () => preview.togglePlaybackFn("track"));
	expect(audio.play).toHaveBeenCalledTimes(2);
	expect(audio.playVolumes.at(-1)).toBeCloseTo(0.28);
	await act(async () => {
		audio.currentTime = 8;
		source.expireFn();
		failReadFn(audio);
	});
	await vi.waitFor(() => expect(audio.src).toContain("track-3.ogg"));
	await act(async () => audio.dispatchEvent(new Event("loadedmetadata")));
	expect(audio.currentTime).toBe(8);
	expect(audio.play).toHaveBeenCalledTimes(3);
	expect(preview.playing).toBe(true);
	expect(preview.activeResourceUid).toBe("track");
	expect(AudioStub.instances).toHaveLength(1);
});

it("resumes only after the renewed source is ready when play is requested during its delayed grant", async () => {
	const source = signedSourceFn();
	setMediaUrlFn("track", source.url);
	await renderFn();
	const audio = await playFn();
	await vi.waitFor(() => expect(audio.play).toHaveBeenCalledTimes(1));
	await act(async () => {
		preview.togglePlaybackFn("track");
		source.expireFn();
		failReadFn(audio);
	});
	await vi.waitFor(() => expect(source.requestsFn()).toBe(2));
	await act(async () => {
		preview.togglePlaybackFn("track");
		preview.seekPlaybackFn("track", 0.7);
	});
	expect(audio.play).toHaveBeenCalledTimes(1);
	expect(preview.playbackError).toBeUndefined();
	await act(async () => source.releaseFn());
	await vi.waitFor(() => expect(audio.src).toContain("track-2.ogg"));
	await act(async () => audio.dispatchEvent(new Event("loadedmetadata")));
	expect(audio.currentTime).toBe(7);
	expect(audio.play).toHaveBeenCalledTimes(2);
	expect(preview.playing).toBe(true);
});

it("honors pause and seek before the initial grant resolves without issuing a native play", async () => {
	const source = signedSourceFn(1);
	setMediaUrlFn("track", source.url);
	AudioStub.initialDuration = Number.NaN;
	await renderFn();
	const audio = await playFn();
	await vi.waitFor(() => expect(source.requestsFn()).toBe(1));
	await act(async () => {
		preview.togglePlaybackFn("track");
		preview.seekPlaybackFn("track", 0.6);
		source.releaseFn();
	});
	await vi.waitFor(() => expect(audio.src).toContain("track-1.ogg"));
	await act(async () => {
		audio.duration = 10;
		audio.dispatchEvent(new Event("loadedmetadata"));
	});
	expect(audio.play).not.toHaveBeenCalled();
	expect(preview.playbackProgress).toBe(0.6);
	await act(async () => preview.togglePlaybackFn("track"));
	expect(audio.play).toHaveBeenCalledTimes(1);
	expect(preview.playing).toBe(true);
});

it.each([
	"replacement",
	"unmount",
] as const)(
	"cancels delayed grant renewal on %s before its result can touch retired audio",
	async (retirement) => {
		const source = signedSourceFn();
		setMediaUrlFn("track", source.url);
		await renderFn();
		const audio = await playFn();
		await vi.waitFor(() => expect(audio.play).toHaveBeenCalledTimes(1));
		await act(async () => {
			source.expireFn();
			failReadFn(audio);
		});
		await vi.waitFor(() => expect(source.requestsFn()).toBe(2));
		if (retirement === "replacement")
			await publishResourcesFn([
				resourceFn("track", "2"),
			]);
		else await unmountFn();
		await vi.waitFor(() => expect(source.interruptedFn()).toBe(true));
		await act(async () => source.releaseFn());
		expect(audio.src).toBe("");
		expect(audio.play).toHaveBeenCalledTimes(1);
		if (retirement === "replacement") {
			const successor = await playFn();
			expect(successor.src).toBe(urlFn("track", "2"));
			expect(preview.playbackError).toBeUndefined();
			expect(preview.playing).toBe(true);
		}
	},
);
