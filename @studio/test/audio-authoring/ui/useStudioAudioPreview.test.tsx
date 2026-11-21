// long-file: 318 lines; useStudioAudioPreview resource-ownership scenarios on one AudioStub fixture: retirement, replacement, retained controls, disposal, seek and volume share pending-play and reset assertions.
// @vitest-environment jsdom

import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { AudioStub } from "./useStudioAudioPreview.test/AudioStub";
import {
	loaded,
	preview,
	registry,
	resourceFn,
	urlFn,
	renderFn,
	publishResourcesFn,
	playFn,
	setInitialResourcesFn,
	unmountFn,
} from "./useStudioAudioPreview.test/fixture";
const Uids = {
	track: 6011,
	new: 6012,
	other: 6013,
};

const pendingPlayFn = async (attempt: "initial" | "resume") => {
	let rejectPlayFn!: (cause: DOMException) => void;
	const pending = new Promise<void>((_resolveFn, rejectFn) => {
		rejectPlayFn = rejectFn;
	});
	if (attempt === "initial") AudioStub.initialPlayResult = pending;
	await renderFn();
	const audio = await playFn();
	if (attempt === "resume") {
		await act(async () => preview.togglePlaybackFn(Uids.track));
		audio.playResult = pending;
		await act(async () => preview.togglePlaybackFn(Uids.track));
	}
	return {
		audio,
		rejectPlayFn,
	};
};
const expectDisposedFn = (audio: AudioStub) => {
	expect(audio.pause).toHaveBeenCalledTimes(1);
	expect(audio.removeAttribute).toHaveBeenCalledExactlyOnceWith("src");
	expect(audio.load).toHaveBeenCalledTimes(1);
};
const expectResetFn = () => {
	expect(preview.activeResourceUid).toBeUndefined();
	expect(preview.playing).toBe(false);
	expect(preview.playbackProgress).toBe(0);
	expect(preview.playbackError).toBeUndefined();
};
describe("Studio audio preview resource ownership", () => {
	it("keeps the native audio body opaque while publishing playback ownership and volume", async () => {
		const readOwnerDocumentFn = vi.fn(() => null);
		class NativeAudioStub extends AudioStub {}
		Object.defineProperty(NativeAudioStub.prototype, "ownerDocument", {
			enumerable: true,
			get: readOwnerDocumentFn,
		});
		vi.stubGlobal("Audio", NativeAudioStub);
		await renderFn();
		const audio = await playFn();
		await act(async () => preview.setVolumeFn(35));
		await act(async () => preview.togglePlaybackFn(Uids.track));
		await act(async () => preview.togglePlaybackFn(Uids.track));
		expect(audio.play).toHaveBeenCalledTimes(2);
		expect(audio.volume).toBeCloseTo(0.28);
		expect(readOwnerDocumentFn).not.toHaveBeenCalled();
	});

	it.each([
		"resume",
	] as const)("ignores an intentionally paused %s play rejection", async (attempt) => {
		const { audio, rejectPlayFn } = await pendingPlayFn(attempt);
		await act(async () => preview.togglePlaybackFn(Uids.track));
		expect(preview.playing).toBe(false);
		await act(async () => rejectPlayFn(new DOMException("Paused preview", "AbortError")));
		expect(preview.playbackError).toBeUndefined();
		audio.playResult = undefined;
		await act(async () => preview.togglePlaybackFn(Uids.track));
		expect(preview.playing).toBe(true);
		expect(preview.playbackError).toBeUndefined();
	});

	it.each([
		"resume",
	] as const)("keeps a newer resume when a paused %s play rejects later", async (attempt) => {
		const { audio, rejectPlayFn } = await pendingPlayFn(attempt);
		await act(async () => preview.togglePlaybackFn(Uids.track));
		audio.playResult = undefined;
		await act(async () => preview.togglePlaybackFn(Uids.track));
		await act(async () => rejectPlayFn(new DOMException("Paused preview", "AbortError")));
		expect(audio.paused).toBe(false);
		expect(preview.playing).toBe(true);
		expect(preview.playbackError).toBeUndefined();
	});

	it.each([
		"initial",
	] as const)(
		"reports a current %s play rejection even when it is AbortError",
		async (attempt) => {
			const { rejectPlayFn } = await pendingPlayFn(attempt);
			await act(async () =>
				rejectPlayFn(new DOMException("Current preview failed", "AbortError")),
			);
			expect(preview.playing).toBe(false);
			expect(preview.playbackError).toContain("Current preview failed");
		},
	);

	it("retires deleted Music and clears its playback state through real URL publication", async () => {
		await renderFn();
		expect(AudioStub.instances).toHaveLength(0);
		const audio = await playFn();
		await act(async () => {
			audio.currentTime = 5;
			audio.dispatchEvent(new Event("loadedmetadata"));
			audio.dispatchEvent(new Event("timeupdate"));
		});
		expect(preview.playing).toBe(true);
		expect(preview.playbackProgress).toBe(0.5);
		await act(async () => {
			audio.error = {
				code: 3,
				message: "Invalid preview.",
			};
			audio.dispatchEvent(new Event("error"));
			audio.dispatchEvent(new Event("play"));
		});
		expect(preview.playbackError).toBeDefined();
		await publishResourcesFn([]);
		expectDisposedFn(audio);
		expectResetFn();
		await act(async () => {
			audio.dispatchEvent(new Event("play"));
			audio.dispatchEvent(new Event("error"));
		});
		expectResetFn();
		await unmountFn();
		expectDisposedFn(audio);
	});

	it("retires a replaced SFX version and lazily uses the new URL on explicit play", async () => {
		setInitialResourcesFn([
			resourceFn(
				{
					uid: Uids.track,
					title: "track",
				},
				"1",
				"sfx",
			),
		]);
		await renderFn("sfx");
		const retained = preview;
		await act(async () => preview.setVolumeFn(30));
		const first = await playFn();
		expect(first.src).toBe(urlFn(Uids.track));
		await publishResourcesFn([
			resourceFn(
				{
					uid: Uids.track,
					title: "track",
				},
				"2",
				"sfx",
			),
		]);
		expectDisposedFn(first);
		expectResetFn();
		expect(AudioStub.instances).toHaveLength(1);
		await act(async () => retained.togglePlaybackFn(Uids.track));
		const second = AudioStub.instances.at(-1)!;
		expect(second.src).toBe(urlFn(Uids.track, "2"));
		expect(second.volume).toBeCloseTo(0.24);
		expect(preview.playing).toBe(true);
		await act(async () => {
			first.dispatchEvent(new Event("pause"));
			first.dispatchEvent(new Event("error"));
		});
		expect(preview.playing).toBe(true);
		expect(preview.playbackError).toBeUndefined();
	});

	it("keeps retained controls valid for an unchanged active URL across unrelated publications", async () => {
		await renderFn();
		const retained = preview;
		const audio = await playFn();
		await publishResourcesFn([
			...loaded.resources.map((resource) => ({
				...resource,
				title: "Renamed",
			})),
			resourceFn({
				uid: Uids.new,
				title: "new",
			}),
		]);
		await publishResourcesFn([
			resourceFn({
				uid: Uids.track,
				title: "track",
			}),
		]);
		await act(async () => retained.togglePlaybackFn(Uids.track));
		expect(preview.playing).toBe(false);
		await act(async () => retained.togglePlaybackFn(Uids.track));
		expect(AudioStub.instances).toHaveLength(1);
		expect(audio.pause).toHaveBeenCalledTimes(1);
		expect(audio.play).toHaveBeenCalledTimes(2);
		expect(preview.activeResourceUid).toBe(Uids.track);
		expect(preview.playing).toBe(true);
	});

	it("disposes switching and unmount once and ignores late failures from a retired resume", async () => {
		await renderFn();
		const first = await playFn();
		await act(async () => preview.togglePlaybackFn(Uids.track));
		let rejectPlayFn!: (cause: Error) => void;
		first.playResult = new Promise<void>((_resolveFn, rejectFn) => {
			rejectPlayFn = rejectFn;
		});
		await act(async () => preview.togglePlaybackFn(Uids.track));
		const second = await playFn(Uids.other);
		expect(first.pause).toHaveBeenCalledTimes(2);
		expect(first.removeAttribute).toHaveBeenCalledExactlyOnceWith("src");
		expect(first.load).toHaveBeenCalledTimes(1);
		await act(async () => {
			rejectPlayFn(new Error("Retired preview failed"));
		});
		expect(preview.playing).toBe(true);
		expect(preview.playbackError).toBeUndefined();
		await unmountFn();
		expectDisposedFn(second);
		expect(first.load).toHaveBeenCalledTimes(1);
	});

	it("waits for finite metadata before an initial seek and publishes explicit seek and ended state", async () => {
		AudioStub.initialDuration = Number.NaN;
		await renderFn();
		await act(async () => preview.seekPlaybackFn(Uids.track, 0.5));
		const audio = AudioStub.instances.at(-1)!;
		expect(audio.currentTime).toBe(0);
		expect(preview.playbackProgress).toBe(0);
		audio.duration = Number.POSITIVE_INFINITY;
		await act(async () => audio.dispatchEvent(new Event("durationchange")));
		expect(audio.currentTime).toBe(0);
		audio.duration = 20;
		await act(async () => audio.dispatchEvent(new Event("loadedmetadata")));
		expect(audio.currentTime).toBe(10);
		expect(preview.playbackProgress).toBe(0.5);
		// The stub emits no timeupdate when currentTime is assigned.
		await act(async () => preview.seekPlaybackFn(Uids.track, 0.75));
		expect(audio.currentTime).toBe(15);
		expect(preview.playbackProgress).toBe(0.75);
		audio.currentTime = 20;
		audio.ended = true;
		await act(async () => audio.dispatchEvent(new Event("ended")));
		expect(preview.playbackProgress).toBe(1);
		expect(preview.playing).toBe(false);
	});

	it("rejects retained controls after a type change or unmount without acquiring another body", async () => {
		await renderFn();
		const music = preview;
		await publishResourcesFn([
			resourceFn(
				{
					uid: Uids.track,
					title: "track",
				},
				"2",
				"sfx",
			),
		]);
		await renderFn("sfx");
		await act(async () => {
			music.setVolumeFn(20);
			music.togglePlaybackFn(Uids.track);
			music.seekPlaybackFn(Uids.track, 0.5);
		});
		expect(AudioStub.instances).toHaveLength(0);
		expect(preview.volume).toBe(100);
		const sfx = preview;
		const audio = await playFn();
		expect(audio.src).toBe(urlFn(Uids.track, "2"));
		await unmountFn();
		await act(async () => {
			sfx.togglePlaybackFn(Uids.track);
			sfx.seekPlaybackFn(Uids.track, 0.5);
		});
		expect(AudioStub.instances).toHaveLength(1);
		expectDisposedFn(audio);
	});

	it("applies same-turn master and preview volume to the first native play call", async () => {
		await renderFn();
		const retained = preview;
		await act(async () => {
			registry.set(SoundSettingsAtom, {
				...registry.get(SoundSettingsAtom),
				master: 40,
			});
			retained.setVolumeFn(25);
			retained.togglePlaybackFn(Uids.track);
			// This receipt precedes React's layout effects and cannot be repaired afterward.
			expect(AudioStub.instances[0]?.playVolumes).toEqual([
				0.1,
			]);
		});
		expect(preview.volume).toBe(25);
		expect(AudioStub.instances[0]?.volume).toBeCloseTo(0.1);
	});
});
