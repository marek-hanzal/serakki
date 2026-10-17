import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { Effect, Equal } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import {
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { useResourceUrls } from "~/authoring-session/ui/ResourceUrlSession";

interface ActiveAudio {
	readonly audio: HTMLAudioElement;
	readonly resourceUid: string;
	readonly url: string;
	readonly subscribeFn: (notifyFn: () => void) => () => void;
	readonly seekFx: (progress: number) => Effect.Effect<void>;
	readonly disposeFx: Effect.Effect<void>;
}

interface PreviewState {
	readonly active?: ActiveAudio;
	readonly playbackError?: string;
	readonly volume: number;
}

const mediaEvents = [
	"play",
	"pause",
	"ended",
	"error",
	"durationchange",
	"loadedmetadata",
	"timeupdate",
	"seeked",
] as const;

const createActiveAudioFx = Effect.fn("createEditorPreviewAudioFx")(function* ({
	resourceUid,
	url,
	volume,
	initialProgress,
}: {
	readonly resourceUid: string;
	readonly url: string;
	readonly volume: number;
	readonly initialProgress?: number;
}) {
	return yield* Effect.sync((): ActiveAudio => {
		const audio = new Audio(url);
		audio.volume = volume;
		const listeners = new Set<() => void>();
		let pendingProgress = initialProgress;
		const notifyFn = () => {
			if (
				pendingProgress !== undefined &&
				Number.isFinite(audio.duration) &&
				audio.duration > 0
			) {
				const progress = pendingProgress;
				pendingProgress = undefined;
				audio.currentTime = audio.duration * progress;
			}
			for (const listenerFn of listeners) listenerFn();
		};
		for (const event of mediaEvents) audio.addEventListener(event, notifyFn);
		// AtomRef compares this resource by identity; structural traversal would enter the native DOM.
		return Equal.byReference({
			audio,
			resourceUid,
			url,
			subscribeFn: (notifyFn) => {
				listeners.add(notifyFn);
				return () => {
					listeners.delete(notifyFn);
				};
			},
			seekFx: (progress) =>
				Effect.sync(() => {
					if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
					pendingProgress = undefined;
					audio.currentTime = audio.duration * progress;
					notifyFn();
				}),
			disposeFx: Effect.sync(() => {
				for (const event of mediaEvents) audio.removeEventListener(event, notifyFn);
				listeners.clear();
				audio.pause();
				audio.removeAttribute("src");
				audio.load();
			}),
		});
	});
});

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

/** Owns one lazy audio preview; native media fields remain the playback truth. */
export const useEditorAudioPreview = ({
	resourceUids,
	type,
}: useEditorAudioPreview.Props): useEditorAudioPreview.Output => {
	const sound = useAtomValue(SoundSettingsAtom);
	const registry = useContext(RegistryContext);
	const urls = useResourceUrls(resourceUids);
	const [owner] = useState(() =>
		AtomRef.make<PreviewState>({
			volume: 100,
		}),
	);
	const subscribeOwnerFn = useCallback(
		(notifyFn: () => void) => owner.subscribe(notifyFn),
		[
			owner,
		],
	);
	const readOwnerFn = useCallback(
		() => owner.value,
		[
			owner,
		],
	);
	const state = useSyncExternalStore(subscribeOwnerFn, readOwnerFn, readOwnerFn);
	const inputs = useMemo(
		() => ({
			urls,
			type,
		}),
		[
			urls,
			type,
		],
	);
	const committedInputsRef = useRef<typeof inputs>(undefined);
	const playbackGenerationRef = useRef(0);
	useLayoutEffect(() => {
		committedInputsRef.current = inputs;
		return () => {
			committedInputsRef.current = undefined;
		};
	}, [
		inputs,
	]);
	const disposeActiveFn = useCallback(() => {
		playbackGenerationRef.current += 1;
		const current = owner.value;
		owner.set({
			volume: current.volume,
		});
		if (current.active !== undefined) RendererRuntime.runSync(current.active.disposeFx);
	}, [
		owner,
	]);
	useLayoutEffect(
		() => () => disposeActiveFn(),
		[
			disposeActiveFn,
		],
	);
	useLayoutEffect(() => {
		const active = owner.value.active;
		if (active !== undefined && urls.get(active.resourceUid) !== active.url) disposeActiveFn();
	}, [
		owner,
		urls,
		disposeActiveFn,
	]);
	// A changed source disappears from this render before its native body is retired at commit.
	const active =
		state.active !== undefined && urls.get(state.active.resourceUid) === state.active.url
			? state.active
			: undefined;
	const subscribeMediaFn = useCallback(
		(notifyFn: () => void) => active?.subscribeFn(notifyFn) ?? (() => {}),
		[
			active,
		],
	);
	const readMediaFn = useMemo(() => {
		let snapshot = {
			playing: false,
			progress: 0,
			failed: false,
		};
		return () => {
			const audio = active?.audio;
			const failed = audio !== undefined && audio.error !== null;
			const playing = audio !== undefined && !audio.paused && !audio.ended && !failed;
			const progress =
				audio !== undefined && Number.isFinite(audio.duration) && audio.duration > 0
					? Math.max(0, Math.min(1, audio.currentTime / audio.duration))
					: 0;
			// Cache only projection identity for React; every read consults the native fields.
			if (
				snapshot.playing !== playing ||
				snapshot.progress !== progress ||
				snapshot.failed !== failed
			)
				snapshot = {
					playing,
					progress,
					failed,
				};
			return snapshot;
		};
	}, [
		active,
	]);
	const media = useSyncExternalStore(subscribeMediaFn, readMediaFn, readMediaFn);
	useLayoutEffect(() => {
		if (active !== undefined) active.audio.volume = (state.volume / 100) * (sound.master / 100);
	}, [
		active,
		state.volume,
		sound.master,
	]);
	const resourceLabel = type === "music" ? "Music" : "SFX";
	const playAudioFn = (active: ActiveAudio) => {
		const generation = ++playbackGenerationRef.current;
		void active.audio.play().catch((cause) => {
			// Only this still-owned play attempt may settle; pause/resume/retirement supersede it.
			if (owner.value.active !== active || playbackGenerationRef.current !== generation)
				return;
			active.audio.pause();
			owner.set({
				...owner.value,
				playbackError: String(cause),
			});
		});
	};
	const startPlaybackFn = (resourceUid: string, initialProgress?: number) => {
		const url = committedInputsRef.current?.urls.get(resourceUid);
		if (url === undefined) {
			owner.set({
				...owner.value,
				playbackError: `${resourceLabel} ${resourceUid} is unavailable.`,
			});
			return;
		}
		disposeActiveFn();
		const active = RendererRuntime.runSync(
			createActiveAudioFx({
				resourceUid,
				url,
				volume: (owner.value.volume / 100) * (registry.get(SoundSettingsAtom).master / 100),
				initialProgress,
			}),
		);
		owner.set({
			...owner.value,
			active,
		});
		playAudioFn(active);
	};
	const togglePlaybackFn = (resourceUid: string) => {
		const current = committedInputsRef.current;
		if (current === undefined || current.type !== type) return;
		owner.set({
			...owner.value,
			playbackError: undefined,
		});
		const active = owner.value.active;
		if (active?.resourceUid !== resourceUid || current.urls.get(resourceUid) !== active.url) {
			startPlaybackFn(resourceUid);
			return;
		}
		if (active.audio.paused) playAudioFn(active);
		else {
			playbackGenerationRef.current += 1;
			active.audio.pause();
		}
	};
	const seekPlaybackFn = (resourceUid: string, nextProgress: number) => {
		const current = committedInputsRef.current;
		if (current === undefined || current.type !== type) return;
		const progress = Math.min(1, Math.max(0, nextProgress));
		const active = owner.value.active;
		if (active?.resourceUid !== resourceUid || current.urls.get(resourceUid) !== active.url) {
			startPlaybackFn(resourceUid, progress);
			return;
		}
		RendererRuntime.runSync(active.seekFx(progress));
	};
	return {
		activeResourceUid: active?.resourceUid,
		playbackError:
			state.active !== undefined && active === undefined
				? undefined
				: (state.playbackError ??
					(media.failed
						? `${resourceLabel} ${active?.resourceUid} could not be played.`
						: undefined)),
		playbackProgress: media.progress,
		playing: media.playing,
		setVolumeFn: (volume) => {
			if (committedInputsRef.current?.type === type)
				owner.set({
					...owner.value,
					volume: Math.min(100, Math.max(0, volume)),
				});
		},
		seekPlaybackFn,
		togglePlaybackFn,
		volume: state.volume,
	};
};
