// long-file: 395 lines; one lazy audio preview: the hook selects and settles the single active resource, and createActiveAudioFx owns that element's media grant, play revision and disposal; both share ActiveAudio and its failure callback.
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
import { useResourceUrls } from "~studio/authoring-session/ui/useResourceUrls";
import { createMediaElementSourcesFx } from "~/resource-delivery/fx/createMediaElementSourcesFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

interface ActiveAudio {
	readonly audio: HTMLAudioElement;
	readonly resourceUid: number;
	readonly url: MediaUrl;
	readonly playFn: () => Promise<void>;
	readonly pauseFn: () => void;
	readonly readPlayingIntentFn: () => boolean;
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

const createActiveAudioFx = Effect.fn("createStudioPreviewAudioFx")(function* ({
	resourceUid,
	url,
	volume,
	initialProgress,
	onFailureFn,
}: {
	readonly resourceUid: number;
	readonly url: MediaUrl;
	readonly volume: number;
	readonly initialProgress?: number;
	readonly onFailureFn: () => void;
}) {
	const media = typeof url === "string" ? undefined : yield* createMediaElementSourcesFx();
	return yield* Effect.sync((): ActiveAudio => {
		const audio = new Audio(typeof url === "string" ? url : undefined);
		audio.volume = volume;
		const listeners = new Set<() => void>();
		let pendingProgress = initialProgress;
		let loading: Promise<void> | undefined;
		let pendingPlay = false;
		let playRevision = 0;
		let disposed = false;
		const failedFn = () => {
			loading = undefined;
			pendingPlay = false;
			media?.clearFn(audio);
			onFailureFn();
		};
		const notifyFn = () => {
			if (
				pendingProgress !== undefined &&
				Number.isFinite(audio.duration) &&
				audio.duration > 0
			) {
				const progress = pendingProgress;
				pendingProgress = undefined;
				if (media === undefined) audio.currentTime = audio.duration * progress;
				else media.seekFn(audio, audio.duration * progress);
			}
			for (const listenerFn of listeners) listenerFn();
		};
		for (const event of mediaEvents) audio.addEventListener(event, notifyFn);
		// AtomRef compares this resource by identity; structural traversal would enter the native DOM.
		return Equal.byReference({
			audio,
			resourceUid,
			url,
			playFn: () => {
				if (media === undefined) return audio.play();
				// Before the first grant resolves, no native play exists to carry this pending command.
				pendingPlay = true;
				const revision = ++playRevision;
				loading ??= media.loadFn(audio, url, failedFn);
				return loading.then(() => {
					if (disposed || revision !== playRevision) return;
					pendingPlay = false;
					const playing = media.playFn(audio);
					const sourceRevision = media.readPlayRevisionFn(audio);
					return playing.catch((cause) => {
						// Transport failure/rebind supersedes this attempt without cancelling its play intent.
						if (media.readPlayRevisionFn(audio) === sourceRevision) throw cause;
					});
				});
			},
			pauseFn: () => {
				pendingPlay = false;
				playRevision += 1;
				if (media === undefined) audio.pause();
				else media.pauseFn(audio);
			},
			readPlayingIntentFn: () => {
				if (media === undefined) return !audio.paused;
				return pendingPlay || (media.readPlayingIntentFn(audio) && !audio.ended);
			},
			subscribeFn: (notifyFn) => {
				listeners.add(notifyFn);
				return () => {
					listeners.delete(notifyFn);
				};
			},
			seekFx: (progress) =>
				Effect.sync(() => {
					if (
						media === undefined &&
						(!Number.isFinite(audio.duration) || audio.duration <= 0)
					)
						return;
					pendingProgress = progress;
					notifyFn();
				}),
			disposeFx: Effect.gen(function* () {
				yield* Effect.sync(() => {
					disposed = true;
					pendingPlay = false;
					playRevision += 1;
					for (const event of mediaEvents) audio.removeEventListener(event, notifyFn);
					listeners.clear();
				});
				yield* media?.closeFx ?? Effect.void;
				yield* Effect.sync(() => {
					audio.pause();
					audio.removeAttribute("src");
					audio.load();
				});
			}),
		});
	});
});

export namespace useStudioAudioPreview {
	export interface Props {
		readonly resourceUids: ReadonlyArray<number>;
		readonly type: "music" | "sfx";
	}
	export interface Output {
		readonly activeResourceUid?: number;
		readonly playbackError?: string;
		readonly playbackProgress: number;
		readonly playing: boolean;
		readonly setVolumeFn: (volume: number) => void;
		readonly seekPlaybackFn: (resourceUid: number, progress: number) => void;
		readonly togglePlaybackFn: (resourceUid: number) => void;
		readonly volume: number;
	}
}

/** Owns one lazy audio preview; native media fields remain the playback truth. */
export const useStudioAudioPreview = ({
	resourceUids,
	type,
}: useStudioAudioPreview.Props): useStudioAudioPreview.Output => {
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
			const nativeFailure = audio !== undefined && audio.error !== null;
			const failed = nativeFailure && typeof active?.url === "string";
			const playing = audio !== undefined && !audio.paused && !audio.ended && !nativeFailure;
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
		void active.playFn().catch((cause) => {
			// Only this still-owned play attempt may settle; pause/resume/retirement supersede it.
			if (owner.value.active !== active || playbackGenerationRef.current !== generation)
				return;
			active.pauseFn();
			owner.set({
				...owner.value,
				playbackError: String(cause),
			});
		});
	};
	const startPlaybackFn = (resourceUid: number, initialProgress?: number) => {
		const url = committedInputsRef.current?.urls.get(resourceUid);
		if (url === undefined) {
			owner.set({
				...owner.value,
				playbackError: `${resourceLabel} ${resourceUid} is unavailable.`,
			});
			return;
		}
		disposeActiveFn();
		const active: ActiveAudio = RendererRuntime.runSync(
			createActiveAudioFx({
				resourceUid,
				url,
				volume: (owner.value.volume / 100) * (registry.get(SoundSettingsAtom).master / 100),
				initialProgress,
				onFailureFn: () => {
					if (owner.value.active !== active) return;
					playbackGenerationRef.current += 1;
					active.pauseFn();
					owner.set({
						...owner.value,
						playbackError: `${resourceLabel} ${resourceUid} could not be played.`,
					});
				},
			}),
		);
		owner.set({
			...owner.value,
			active,
		});
		playAudioFn(active);
	};
	const togglePlaybackFn = (resourceUid: number) => {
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
		if (!active.readPlayingIntentFn()) playAudioFn(active);
		else {
			playbackGenerationRef.current += 1;
			active.pauseFn();
		}
	};
	const seekPlaybackFn = (resourceUid: number, nextProgress: number) => {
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
