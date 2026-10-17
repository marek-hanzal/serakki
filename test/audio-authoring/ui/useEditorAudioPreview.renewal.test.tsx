// @vitest-environment jsdom

import { act } from "react";
import { expect, it, vi } from "vitest";
import { AudioStub } from "./useEditorAudioPreview.test/AudioStub";
import { failReadFn, signedSourceFn } from "./useEditorAudioPreview.test/signedSource";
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

it.each([
	"initial",
	"resume",
] as const)(
	"preserves pending %s play and position when renewal aborts the old transport",
	async (attempt) => {
		const source = signedSourceFn();
		let abortPlayFn: (cause: DOMException) => void = () => undefined;
		const pending = new Promise<void>((_resolveFn, rejectFn) => {
			abortPlayFn = rejectFn;
		});
		if (attempt === "initial") AudioStub.initialPlayResult = pending;
		setMediaUrlFn("track", source.url);
		await renderFn();
		const audio = await playFn();
		await vi.waitFor(() => expect(audio.play).toHaveBeenCalledTimes(1));
		if (attempt === "resume") {
			await act(async () => preview.togglePlaybackFn("track"));
			audio.playResult = pending;
			await act(async () => preview.togglePlaybackFn("track"));
		}
		audio.playResult = undefined;
		// Native load rejects pending play promises before the replacement reaches metadata.
		audio.load.mockImplementation(() => {
			if (!audio.paused)
				abortPlayFn(new DOMException("Play interrupted by transport load.", "AbortError"));
			audio.currentTime = 0;
			audio.paused = true;
			audio.error = null;
		});
		await act(async () => {
			audio.currentTime = 4;
			source.expireFn();
			failReadFn(audio);
		});
		await vi.waitFor(() => expect(source.requestsFn()).toBe(2));
		await act(async () => source.releaseFn());
		await vi.waitFor(() => expect(audio.src).toContain("track-2.ogg"));
		await act(async () => audio.dispatchEvent(new Event("loadedmetadata")));
		expect(preview.playbackError).toBeUndefined();
		expect(preview.playing).toBe(true);
		expect(audio.currentTime).toBe(4);
		expect(preview.playbackProgress).toBe(0.4);
		expect(audio.play).toHaveBeenCalledTimes(attempt === "initial" ? 2 : 3);
		expect(AudioStub.instances).toHaveLength(1);
	},
);

it("preserves pending play when an expired source rejects it while the replacement grant waits", async () => {
	const source = signedSourceFn();
	let rejectPlayFn: (cause: DOMException) => void = () => undefined;
	AudioStub.initialPlayResult = new Promise<void>((_resolveFn, rejectFn) => {
		rejectPlayFn = rejectFn;
	});
	AudioStub.initialDuration = Number.NaN;
	setMediaUrlFn("track", source.url);
	await renderFn();
	const audio = await playFn();
	await vi.waitFor(() => expect(audio.play).toHaveBeenCalledTimes(1));
	await act(async () => {
		source.expireFn();
		audio.error = {
			code: 4,
			message: "Expired source failed before metadata.",
		};
		// Native dedicated source failure fires error before rejecting pending play promises.
		audio.dispatchEvent(new Event("error"));
		rejectPlayFn(new DOMException("Failed media source.", "NotSupportedError"));
	});
	await vi.waitFor(() => expect(source.requestsFn()).toBe(2));
	expect(audio.src).toContain("track-1.ogg");
	expect(preview.playbackError).toBeUndefined();
	audio.playResult = undefined;
	await act(async () => source.releaseFn());
	await vi.waitFor(() => expect(audio.src).toContain("track-2.ogg"));
	await act(async () => {
		audio.duration = 10;
		audio.dispatchEvent(new Event("loadedmetadata"));
	});
	expect(preview.playbackError).toBeUndefined();
	expect(preview.playing).toBe(true);
	expect(audio.play).toHaveBeenCalledTimes(2);
	expect(AudioStub.instances).toHaveLength(1);
});

it.each([
	"initial",
	"resume",
] as const)("reports a current renewable %s play AbortError without retrying", async (attempt) => {
	const source = signedSourceFn();
	let rejectPlayFn: (cause: DOMException) => void = () => undefined;
	const pending = new Promise<void>((_resolveFn, rejectFn) => {
		rejectPlayFn = rejectFn;
	});
	if (attempt === "initial") AudioStub.initialPlayResult = pending;
	setMediaUrlFn("track", source.url);
	await renderFn();
	const audio = await playFn();
	await vi.waitFor(() => expect(audio.play).toHaveBeenCalledTimes(1));
	if (attempt === "resume") {
		await act(async () => preview.togglePlaybackFn("track"));
		audio.playResult = pending;
		await act(async () => preview.togglePlaybackFn("track"));
	}
	await act(async () =>
		rejectPlayFn(new DOMException("Current renewable play failed.", "AbortError")),
	);
	expect(preview.playing).toBe(false);
	expect(preview.playbackError).toContain("Current renewable play failed.");
	expect(audio.play).toHaveBeenCalledTimes(attempt === "initial" ? 1 : 2);
	expect(source.requestsFn()).toBe(1);
});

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
