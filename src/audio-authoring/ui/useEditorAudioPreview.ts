import { useAtomValue } from "@effect/atom-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { useResourceUrls } from "~/authoring-session/ui/ResourceUrlSession";

interface ActiveAudio {
	readonly audio: HTMLAudioElement;
	readonly disposeFn: () => void;
	readonly resourceUid: string;
	readonly url: string;
}

export namespace useEditorAudioPreview {
	export interface Props {
		readonly resourceUids: ReadonlyArray<string>;
		readonly type: "music" | "sfx";
	}
	export interface Output {
		readonly activeResourceUid?: string;
		readonly playbackError?: string;
		readonly playbackProgress: number;
		readonly playing: boolean;
		readonly setVolumeFn: (volume: number) => void;
		readonly seekPlaybackFn: (resourceUid: string, progress: number) => void;
		readonly togglePlaybackFn: (resourceUid: string) => void;
		readonly volume: number;
	}
}

/** Owns one lazy audio preview and disposes its media body when its surface leaves. */
export const useEditorAudioPreview = ({
	resourceUids,
	type,
}: useEditorAudioPreview.Props): useEditorAudioPreview.Output => {
	const sound = useAtomValue(SoundSettingsAtom);
	const urls = useResourceUrls(resourceUids);
	const activeAudioRef = useRef<ActiveAudio | undefined>(undefined);
	const playbackGenerationRef = useRef(0);
	const [activeResourceUid, setActiveResourceUidFn] = useState<string>();
	const [playbackDuration, setPlaybackDurationFn] = useState(0);
	const [playbackTime, setPlaybackTimeFn] = useState(0);
	const [playing, setPlayingFn] = useState(false);
	const [playbackError, setPlaybackErrorFn] = useState<string>();
	const [volume, setVolumeStateFn] = useState(100);
	const resourceLabel = type === "music" ? "Music" : "SFX";
	const disposeActiveFn = useCallback(() => {
		playbackGenerationRef.current += 1;
		const active = activeAudioRef.current;
		if (active === undefined) return;
		activeAudioRef.current = undefined;
		active.disposeFn();
		active.audio.pause();
		active.audio.removeAttribute("src");
		active.audio.load();
	}, []);

	useEffect(
		() => () => {
			disposeActiveFn();
		},
		[
			disposeActiveFn,
		],
	);

	useEffect(() => {
		const active = activeAudioRef.current;
		if (active === undefined || urls.get(active.resourceUid) === active.url) return;
		disposeActiveFn();
		setActiveResourceUidFn(undefined);
		setPlaybackDurationFn(0);
		setPlaybackTimeFn(0);
		setPlayingFn(false);
		setPlaybackErrorFn(undefined);
	}, [
		disposeActiveFn,
		urls,
	]);

	const setVolumeFn = (nextVolume: number) => {
		const boundedVolume = Math.min(100, Math.max(0, nextVolume));
		setVolumeStateFn(boundedVolume);
		if (activeAudioRef.current !== undefined)
			activeAudioRef.current.audio.volume = (boundedVolume / 100) * (sound.master / 100);
	};

	useEffect(() => {
		if (activeAudioRef.current !== undefined)
			activeAudioRef.current.audio.volume = (volume / 100) * (sound.master / 100);
	}, [
		sound.master,
		volume,
	]);

	const playAudioFn = (active: ActiveAudio) => {
		const generation = ++playbackGenerationRef.current;
		void active.audio.play().catch((cause) => {
			// Pause or a newer request may supersede play() before its native Promise settles.
			if (activeAudioRef.current !== active || playbackGenerationRef.current !== generation)
				return;
			setPlayingFn(false);
			setPlaybackErrorFn(String(cause));
		});
	};

	const startPlaybackFn = (resourceUid: string, initialProgress?: number) => {
		const url = urls.get(resourceUid);
		if (url === undefined) {
			setPlaybackErrorFn(`${resourceLabel} ${resourceUid} is unavailable.`);
			return;
		}
		setPlaybackErrorFn(undefined);
		disposeActiveFn();
		setPlaybackDurationFn(0);
		setPlaybackTimeFn(0);
		const audio = new Audio(url);
		let pendingInitialProgress = initialProgress;
		audio.volume = (volume / 100) * (sound.master / 100);
		const updateTimeFn = () => {
			if (activeAudioRef.current?.audio === audio) setPlaybackTimeFn(audio.currentTime);
		};
		const updateDurationFn = () => {
			if (activeAudioRef.current?.audio !== audio) return;
			const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
			setPlaybackDurationFn(duration);
			if (pendingInitialProgress !== undefined && duration > 0) {
				audio.currentTime = duration * pendingInitialProgress;
				pendingInitialProgress = undefined;
				setPlaybackTimeFn(audio.currentTime);
			}
		};
		const onPlayFn = () => {
			if (activeAudioRef.current?.audio === audio) setPlayingFn(true);
		};
		const onPauseFn = () => {
			if (activeAudioRef.current?.audio !== audio) return;
			setPlayingFn(false);
			setPlaybackTimeFn(audio.currentTime);
		};
		const onErrorFn = () => {
			if (activeAudioRef.current?.audio !== audio) return;
			setPlayingFn(false);
			setPlaybackErrorFn(`${resourceLabel} ${resourceUid} could not be played.`);
		};
		audio.addEventListener("play", onPlayFn);
		audio.addEventListener("pause", onPauseFn);
		audio.addEventListener("ended", onPauseFn);
		audio.addEventListener("error", onErrorFn);
		audio.addEventListener("durationchange", updateDurationFn);
		audio.addEventListener("loadedmetadata", updateDurationFn);
		audio.addEventListener("timeupdate", updateTimeFn);
		const active: ActiveAudio = {
			audio,
			resourceUid,
			url,
			disposeFn: () => {
				audio.removeEventListener("play", onPlayFn);
				audio.removeEventListener("pause", onPauseFn);
				audio.removeEventListener("ended", onPauseFn);
				audio.removeEventListener("error", onErrorFn);
				audio.removeEventListener("durationchange", updateDurationFn);
				audio.removeEventListener("loadedmetadata", updateDurationFn);
				audio.removeEventListener("timeupdate", updateTimeFn);
			},
		};
		activeAudioRef.current = active;
		setActiveResourceUidFn(resourceUid);
		setPlayingFn(false);
		playAudioFn(active);
	};
	const togglePlaybackFn = (resourceUid: string) => {
		setPlaybackErrorFn(undefined);
		const active = activeAudioRef.current;
		if (active?.resourceUid !== resourceUid) {
			startPlaybackFn(resourceUid);
			return;
		}
		if (active.audio.paused) {
			playAudioFn(active);
		} else {
			playbackGenerationRef.current += 1;
			active.audio.pause();
		}
	};
	const seekPlaybackFn = (resourceUid: string, nextProgress: number) => {
		const progress = Math.min(1, Math.max(0, nextProgress));
		const active = activeAudioRef.current;
		if (active?.resourceUid !== resourceUid) {
			startPlaybackFn(resourceUid, progress);
			return;
		}
		if (!Number.isFinite(active.audio.duration) || active.audio.duration <= 0) return;
		active.audio.currentTime = active.audio.duration * progress;
		setPlaybackTimeFn(active.audio.currentTime);
	};

	return {
		activeResourceUid,
		playbackError,
		playbackProgress: playbackDuration > 0 ? Math.min(1, playbackTime / playbackDuration) : 0,
		playing,
		setVolumeFn,
		seekPlaybackFn,
		togglePlaybackFn,
		volume,
	};
};
