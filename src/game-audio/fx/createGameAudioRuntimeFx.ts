import { createMediaElementSourcesFx } from "~/resource-delivery/fx/createMediaElementSourcesFx";
import { Effect, Exit, FiberMap, Random, Scope } from "effect";
import { isMatching, P } from "ts-pattern";

import type { SoundSettings } from "~/application-settings/type/SoundSettings";
import type { GameAudioCue } from "~/game-audio/type/GameAudioCue";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";

interface MusicSlot {
	readonly audio: HTMLAudioElement;
	readonly gain: GainNode;
}

interface SfxSlot extends MusicSlot {
	busy: boolean;
	generation: number;
}

export namespace createGameAudioRuntimeFx {
	export interface Props {
		readonly game: Pick<PlayableGame, "getResourceUrlFn" | "resources"> & {
			readonly config: Pick<GameConfig, "music" | "sfx">;
		};
		readonly sound: SoundSettings;
		readonly crossfadeSeconds?: number;
		readonly maximumSfxVoices?: number;
	}

	export interface Result {
		readonly prepareFx: Effect.Effect<void, unknown, never>;
		readonly unlockFx: Effect.Effect<void, unknown, never>;
		readonly playFx: (cues: ReadonlyArray<GameAudioCue>) => Effect.Effect<void, never, never>;
		readonly setPlaylistFx: (
			playlistUid: string | undefined,
		) => Effect.Effect<void, never, never>;
		readonly setSoundFx: (sound: SoundSettings) => Effect.Effect<void, never, never>;
		readonly releaseSessionFx: Effect.Effect<void, never, never>;
		readonly closeFx: Effect.Effect<void, unknown, never>;
	}
}

/** Owns one immutable package's streamed Music and bounded lazy SFX mixer. */
export const createGameAudioRuntimeFx = Effect.fn("createGameAudioRuntimeFx")(function* ({
	game,
	sound: initialSound,
	crossfadeSeconds = 2,
	maximumSfxVoices = 8,
}: createGameAudioRuntimeFx.Props) {
	const random = yield* Random.Random;
	const media = yield* createMediaElementSourcesFx();
	const waitScope = yield* Scope.make();
	const waits = yield* FiberMap.make<"music", void, unknown>().pipe(Scope.provide(waitScope));
	const runWaitFn = yield* FiberMap.runtime(waits)<never>();
	return yield* Effect.gen(function* () {
		const packagedMusicIds = new Set(
			game.resources.filter(({ type }) => type === "music").map(({ uid }) => uid),
		);
		let playlistUid = game.config.music?.defaultPlaylistUid;
		let musicIds = (
			playlistUid === undefined
				? []
				: (game.config.music?.playlists[playlistUid]?.tracks ?? [])
		).filter((id) => packagedMusicIds.has(id));
		const sfxIds = new Set(
			game.resources.filter(({ type }) => type === "sfx").map(({ uid }) => uid),
		);
		let sound = initialSound;
		let disposed = false;
		let unlocked = false;
		let context: AudioContext | null = null;
		let masterGain: GainNode | null = null;
		let musicGain: GainNode | null = null;
		let sfxGain: GainNode | null = null;
		let musicSlots: ReadonlyArray<MusicSlot> = [];
		let sfxSlots: ReadonlyArray<SfxSlot> = [];
		let activeMusicSlot: MusicSlot | undefined;
		let pendingMusicSlot: MusicSlot | undefined;
		let playlistChangePending = false;
		let lastMusicId: string | undefined;
		let musicBag: Array<string> = [];
		let transitioning = false;
		let musicGeneration = 0;
		const failedMusic = new Set<string>();
		const ownsPlaylistSlotFn = (slot: MusicSlot) =>
			activeMusicSlot === slot || pendingMusicSlot === slot;

		const applySoundFn = () => {
			if (context === null) return;
			masterGain?.gain.setValueAtTime(sound.master / 100, context.currentTime);
			musicGain?.gain.setValueAtTime(sound.music / 100, context.currentTime);
			sfxGain?.gain.setValueAtTime(sound.sfx / 100, context.currentTime);
		};

		const nextRandomMusicIdFn = () => {
			const available = musicIds.filter((id) => !failedMusic.has(id));
			if (available.length === 0) return undefined;
			if (musicBag.length === 0) {
				musicBag = [
					...(available.length > 1 && lastMusicId !== undefined
						? available.filter((id) => id !== lastMusicId)
						: available),
				];
				for (let index = musicBag.length - 1; index > 0; index -= 1) {
					const swapIndex = Math.floor(random.nextDoubleUnsafe() * (index + 1));
					const current = musicBag[index]!;
					musicBag[index] = musicBag[swapIndex]!;
					musicBag[swapIndex] = current;
				}
			}
			return musicBag.shift();
		};

		const clearSlotFn = (slot: MusicSlot) => {
			media.clearFn(slot.audio);
			media.pauseFn(slot.audio);
			slot.audio.removeAttribute("src");
			slot.audio.load();
		};
		const rampSlotFn = (slot: MusicSlot, value: number) => {
			if (context === null) return;
			slot.gain.gain.cancelScheduledValues(context.currentTime);
			slot.gain.gain.setValueAtTime(slot.gain.gain.value, context.currentTime);
			slot.gain.gain.linearRampToValueAtTime(value, context.currentTime + crossfadeSeconds);
		};
		const stopMusicFn = () => {
			const generation = ++musicGeneration;
			runWaitFn("music", Effect.void);
			if (pendingMusicSlot !== undefined) clearSlotFn(pendingMusicSlot);
			pendingMusicSlot = undefined;
			if (activeMusicSlot === undefined) return;
			transitioning = true;
			for (const slot of musicSlots) rampSlotFn(slot, 0);
			runWaitFn(
				"music",
				Effect.gen(function* () {
					yield* Effect.sleep(crossfadeSeconds * 1000);
					if (disposed || generation !== musicGeneration) return;
					for (const slot of musicSlots) clearSlotFn(slot);
					activeMusicSlot = undefined;
					transitioning = false;
					if (playlistChangePending) applyPlaylistChangeFn();
				}),
			);
		};

		let startMusicFn: (resourceUid: string) => void = () => undefined;
		const startRandomMusicFn = () => {
			const resourceUid = nextRandomMusicIdFn();
			if (resourceUid !== undefined) startMusicFn(resourceUid);
			else stopMusicFn();
		};
		const applyPlaylistChangeFn = () => {
			if (disposed || !unlocked || transitioning) return;
			playlistChangePending = false;
			startRandomMusicFn();
		};

		const createSlotFn = (activeContext: AudioContext): MusicSlot => {
			const audio = new Audio();
			audio.preload = "metadata";
			audio.crossOrigin = "anonymous";
			const source = activeContext.createMediaElementSource(audio);
			const gain = activeContext.createGain();
			gain.gain.setValueAtTime(0, activeContext.currentTime);
			source.connect(gain);
			gain.connect(musicGain!);
			const slot: MusicSlot = {
				audio,
				gain,
			};
			audio.addEventListener("timeupdate", () => {
				if (disposed || activeMusicSlot !== slot) return;
				if (transitioning || pendingMusicSlot !== undefined) return;
				if (
					!Number.isFinite(audio.duration) ||
					audio.duration - audio.currentTime > crossfadeSeconds
				)
					return;
				startRandomMusicFn();
			});
			audio.addEventListener("ended", () => {
				if (disposed || !ownsPlaylistSlotFn(slot)) return;
				musicGeneration += 1;
				runWaitFn("music", Effect.void);
				transitioning = false;
				activeMusicSlot = undefined;
				pendingMusicSlot = undefined;
				for (const candidate of musicSlots) clearSlotFn(candidate);
				applyPlaylistChangeFn();
			});

			return slot;
		};

		const releaseSfxSlotFn = (slot: SfxSlot) => {
			if (!slot.busy) return;
			media.clearFn(slot.audio);
			slot.busy = false;
			media.pauseFn(slot.audio);
			slot.audio.removeAttribute("src");
			slot.audio.load();
		};

		const createSfxSlotFn = (activeContext: AudioContext): SfxSlot => {
			const audio = new Audio();
			audio.preload = "none";
			audio.crossOrigin = "anonymous";
			const source = activeContext.createMediaElementSource(audio);
			const gain = activeContext.createGain();
			source.connect(gain);
			gain.connect(sfxGain!);
			const slot: SfxSlot = {
				audio,
				gain,
				busy: false,
				generation: 0,
			};
			audio.addEventListener("ended", () => releaseSfxSlotFn(slot));
			return slot;
		};

		const ensureContextFn = () => {
			if (disposed || context !== null || typeof window === "undefined") return;
			const activeContext = new window.AudioContext({
				latencyHint: "interactive",
			});
			const nextMasterGain = activeContext.createGain();
			const nextMusicGain = activeContext.createGain();
			const nextSfxGain = activeContext.createGain();
			nextMusicGain.connect(nextMasterGain);
			nextSfxGain.connect(nextMasterGain);
			nextMasterGain.connect(activeContext.destination);
			context = activeContext;
			masterGain = nextMasterGain;
			musicGain = nextMusicGain;
			sfxGain = nextSfxGain;
			musicSlots = [
				createSlotFn(activeContext),
				createSlotFn(activeContext),
			];
			sfxSlots = Array.from(
				{
					length: maximumSfxVoices,
				},
				() => createSfxSlotFn(activeContext),
			);
			applySoundFn();
		};

		startMusicFn = (resourceUid) => {
			const activeContext = context;
			if (disposed || !unlocked || activeContext === null) return;
			if (!musicIds.includes(resourceUid)) return;
			const previous = activeMusicSlot;
			const next = musicSlots.find((slot) => slot !== previous);
			if (next === undefined) return;
			const generation = ++musicGeneration;
			runWaitFn("music", Effect.void);
			clearSlotFn(next);
			pendingMusicSlot = next;
			const loading = media.loadFn(next.audio, game.getResourceUrlFn(resourceUid), () => {
				if (disposed || generation !== musicGeneration || !ownsPlaylistSlotFn(next)) return;
				failedMusic.add(resourceUid);
				pendingMusicSlot = undefined;
				transitioning = false;
				applyPlaylistChangeFn();
			});
			next.gain.gain.cancelScheduledValues(activeContext.currentTime);
			next.gain.gain.setValueAtTime(
				previous === undefined ? 1 : 0,
				activeContext.currentTime,
			);
			void loading
				.then(() => {
					if (disposed || generation !== musicGeneration || pendingMusicSlot !== next)
						return;
					return media.playFn(next.audio);
				})
				.then(
					() => {
						if (disposed || generation !== musicGeneration || pendingMusicSlot !== next)
							return;
						pendingMusicSlot = undefined;
						activeMusicSlot = next;
						lastMusicId = resourceUid;
						if (previous === undefined) return;
						transitioning = true;
						const endAt = activeContext.currentTime + crossfadeSeconds;
						next.gain.gain.linearRampToValueAtTime(1, endAt);
						previous.gain.gain.cancelScheduledValues(activeContext.currentTime);
						previous.gain.gain.setValueAtTime(
							previous.gain.gain.value,
							activeContext.currentTime,
						);
						previous.gain.gain.linearRampToValueAtTime(0, endAt);
						runWaitFn(
							"music",
							Effect.gen(function* () {
								yield* Effect.sleep(crossfadeSeconds * 1000);
								if (disposed || generation !== musicGeneration) return;
								clearSlotFn(previous);
								transitioning = false;
								if (playlistChangePending) applyPlaylistChangeFn();
							}),
						);
					},
					(error: unknown) => {
						if (disposed || generation !== musicGeneration) return;
						if (
							isMatching(
								P.intersection(P.instanceOf(DOMException), {
									name: "NotAllowedError",
								}),
								error,
							)
						) {
							unlocked = false;
							if (pendingMusicSlot === next) pendingMusicSlot = undefined;
							clearSlotFn(next);
							transitioning = false;
							return;
						}
						failedMusic.add(resourceUid);
						if (pendingMusicSlot === next) {
							pendingMusicSlot = undefined;
							transitioning = false;
							applyPlaylistChangeFn();
						}
					},
				);
		};

		const playCueFn = (cue: GameAudioCue) => {
			const activeContext = context;
			const resourceUid = game.config.sfx?.events[cue.event];
			if (disposed || !unlocked || activeContext === null) return;
			if (sound.master === 0 || sound.sfx === 0) return;
			if (resourceUid === undefined || !sfxIds.has(resourceUid)) return;
			const slot = sfxSlots.find(({ busy }) => !busy);
			if (slot === undefined) return;
			slot.busy = true;
			slot.generation += 1;
			const generation = slot.generation;
			slot.gain.gain.setValueAtTime(
				Math.min(1, 0.55 + cue.strength * 0.15),
				activeContext.currentTime,
			);
			void media
				.loadFn(slot.audio, game.getResourceUrlFn(resourceUid), () => {
					if (slot.generation === generation) releaseSfxSlotFn(slot);
				})
				.then(() => {
					if (disposed || slot.generation !== generation || !slot.busy) return;
					return media.playFn(slot.audio);
				})
				.catch(() => {
					if (slot.generation === generation) releaseSfxSlotFn(slot);
				});
		};

		const closeExitFx = yield* Effect.cached(
			Effect.gen(function* () {
				if (disposed) return;
				disposed = true;
				// Join cancelled waits before their native voices and AudioContext are released.
				yield* Scope.close(waitScope, Exit.void);
				yield* Effect.tryPromise({
					try: async () => {
						for (const slot of musicSlots) clearSlotFn(slot);
						for (const slot of sfxSlots) releaseSfxSlotFn(slot);
						musicSlots = [];
						sfxSlots = [];
						const closingContext = context;
						context = null;
						masterGain = null;
						musicGain = null;
						sfxGain = null;
						if (closingContext !== null && closingContext.state !== "closed") {
							await closingContext.close();
						}
					},
					catch: (cause) => cause,
				});
			}).pipe(Effect.ensuring(media.closeFx), Effect.exit, Effect.uninterruptible),
		);

		return {
			prepareFx: Effect.try({
				try: ensureContextFn,
				catch: (cause) => cause,
			}),
			unlockFx: Effect.tryPromise({
				try: async () => {
					ensureContextFn();
					if (context === null) return;
					if (context.state === "suspended") await context.resume();
					unlocked = true;
					if (playlistChangePending) {
						applyPlaylistChangeFn();
					} else if (activeMusicSlot === undefined && pendingMusicSlot === undefined) {
						startRandomMusicFn();
					}
				},
				catch: (cause) => cause,
			}),
			playFx: (cues) =>
				Effect.sync(() => {
					for (const cue of cues) playCueFn(cue);
				}),
			setPlaylistFx: (nextUid) =>
				Effect.sync(() => {
					if (disposed || nextUid === playlistUid) return;
					playlistUid = nextUid;
					const tracks =
						nextUid === undefined
							? undefined
							: game.config.music?.playlists[nextUid]?.tracks;
					musicIds = (tracks ?? []).filter((uid) => packagedMusicIds.has(uid));
					musicBag = [];
					playlistChangePending = true;
					applyPlaylistChangeFn();
				}),
			setSoundFx: (nextSound) =>
				Effect.sync(() => {
					sound = nextSound;
					applySoundFn();
				}),
			releaseSessionFx: Effect.sync(() => {
				if (disposed) return;
				for (const slot of sfxSlots) releaseSfxSlotFn(slot);
			}),
			closeFx: closeExitFx.pipe(Effect.flatMap((exit) => exit)),
		} satisfies createGameAudioRuntimeFx.Result;
	});
});
