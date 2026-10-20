import { createMediaElementSourcesFx } from "~/resource-delivery/fx/createMediaElementSourcesFx";
import { Effect, Exit, FiberMap, Random, Scope } from "effect";

import type { SoundSettings } from "~/application-settings/type/SoundSettings";
import type { GameAudioCue } from "~/game-audio/type/GameAudioCue";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";

interface MusicSlot {
	readonly audio: HTMLAudioElement;
	readonly gain: GainNode;
	resourceUid?: string;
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
		readonly requestDetailMusicFx: (
			resourceUid: string | undefined,
		) => Effect.Effect<void, never, never>;
		readonly setSoundFx: (sound: SoundSettings) => Effect.Effect<void, never, never>;
		readonly closeFx: Effect.Effect<void, unknown, never>;
	}
}

/** Owns one streamed Music mixer and one bounded, lazy SFX mixer for a Game route. */
export const createGameAudioRuntimeFx = Effect.fn("createGameAudioRuntimeFx")(function* ({
	game,
	sound: initialSound,
	crossfadeSeconds = 2,
	maximumSfxVoices = 8,
}: createGameAudioRuntimeFx.Props) {
	const random = yield* Random.Random;
	const media = yield* createMediaElementSourcesFx();
	const waitScope = yield* Scope.make();
	const waits = yield* FiberMap.make<"music" | "detail", void, unknown>().pipe(
		Scope.provide(waitScope),
	);
	const runWaitFn = yield* FiberMap.runtime(waits)<never>();
	return yield* Effect.sync(() => {
		const packagedMusicIds = new Set(
			game.resources.filter(({ type }) => type === "music").map(({ uid }) => uid),
		);
		const musicIds = (game.config.music?.playlist ?? []).filter((id) =>
			packagedMusicIds.has(id),
		);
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
		let lastMusicId: string | undefined;
		let musicBag: Array<string> = [];
		let transitioning = false;
		let musicGeneration = 0;
		const failedMusic = new Set<string>();
		let detailMusicId: string | undefined;
		let detailSlots: ReadonlyArray<MusicSlot> = [];
		let activeDetailSlot: MusicSlot | undefined;
		let detailGeneration = 0;
		let detailTransitioning = false;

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
			slot.resourceUid = undefined;
		};

		let startMusicFn: (resourceUid: string) => void = () => undefined;
		const startRandomMusicFn = () => {
			const resourceUid = nextRandomMusicIdFn();
			if (resourceUid !== undefined) startMusicFn(resourceUid);
		};

		const createSlotFn = (activeContext: AudioContext, detail = false): MusicSlot => {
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
			if (detail) return slot;
			audio.addEventListener("timeupdate", () => {
				if (disposed || activeMusicSlot !== slot) return;
				if (detailMusicId !== undefined || transitioning) return;
				if (
					!Number.isFinite(audio.duration) ||
					audio.duration - audio.currentTime > crossfadeSeconds
				)
					return;
				startRandomMusicFn();
			});
			audio.addEventListener("ended", () => {
				if (disposed || activeMusicSlot !== slot || detailMusicId !== undefined) return;
				musicGeneration += 1;
				runWaitFn("music", Effect.void);
				transitioning = false;
				activeMusicSlot = undefined;
				for (const candidate of musicSlots) clearSlotFn(candidate);
				startRandomMusicFn();
			});

			return slot;
		};

		const releaseSfxSlotFn = (slot: SfxSlot) => {
			if (!slot.busy) return;
			media.clearFn(slot.audio);
			slot.busy = false;
			slot.resourceUid = undefined;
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
			if (disposed || !unlocked || detailMusicId !== undefined || activeContext === null)
				return;
			if (!musicIds.includes(resourceUid)) return;
			const previous = activeMusicSlot;
			const next = musicSlots.find((slot) => slot !== previous);
			if (next === undefined) return;
			const generation = ++musicGeneration;
			runWaitFn("music", Effect.void);
			clearSlotFn(next);
			next.resourceUid = resourceUid;
			const loading = media.loadFn(next.audio, game.getResourceUrlFn(resourceUid), () => {
				if (next.resourceUid !== undefined) failedMusic.add(next.resourceUid);
				if (
					disposed ||
					generation !== musicGeneration ||
					activeMusicSlot !== next ||
					detailMusicId !== undefined
				)
					return;
				transitioning = false;
				startRandomMusicFn();
			});
			next.gain.gain.cancelScheduledValues(activeContext.currentTime);
			next.gain.gain.setValueAtTime(
				previous === undefined ? 1 : 0,
				activeContext.currentTime,
			);
			activeMusicSlot = next;
			lastMusicId = resourceUid;
			transitioning = previous !== undefined;
			void loading
				.then(() => {
					if (disposed || generation !== musicGeneration || activeMusicSlot !== next)
						return;
					return media.playFn(next.audio);
				})
				.then(
					() => {
						if (
							disposed ||
							generation !== musicGeneration ||
							detailMusicId !== undefined ||
							activeMusicSlot !== next
						)
							return;
						if (previous === undefined) return;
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
							}),
						);
					},
					() => {
						if (disposed || generation !== musicGeneration) return;
						failedMusic.add(resourceUid);
						if (activeMusicSlot === next) {
							transitioning = false;
							startRandomMusicFn();
						}
					},
				);
		};

		const rampSlotFn = (slot: MusicSlot, value: number) => {
			if (context === null) return;
			slot.gain.gain.cancelScheduledValues(context.currentTime);
			slot.gain.gain.setValueAtTime(slot.gain.gain.value, context.currentTime);
			slot.gain.gain.linearRampToValueAtTime(value, context.currentTime + crossfadeSeconds);
		};

		// The global voices retain their media and position while the detail owns the mixer.
		// Two lazy detail voices allow a new excerpt to crossfade without restarting the global pool.
		const transitionDetailFn = (resourceUid: string | undefined) => {
			if (disposed || !unlocked || context === null) return;
			const generation = ++detailGeneration;
			runWaitFn("detail", Effect.void);
			detailTransitioning = true;
			if (resourceUid === undefined) {
				for (const slot of detailSlots) rampSlotFn(slot, 0);
				if (activeMusicSlot === undefined) startRandomMusicFn();
				else {
					const global = activeMusicSlot;
					void media.playFn(global.audio).then(
						() => {
							if (generation === detailGeneration && !disposed) rampSlotFn(global, 1);
						},
						() => {
							if (generation === detailGeneration && !disposed) {
								failedMusic.add(global.resourceUid!);
								startRandomMusicFn();
							}
						},
					);
				}
				runWaitFn(
					"detail",
					Effect.gen(function* () {
						yield* Effect.sleep(crossfadeSeconds * 1000);
						if (disposed || generation !== detailGeneration) return;
						for (const slot of detailSlots) clearSlotFn(slot);
						activeDetailSlot = undefined;
						detailTransitioning = false;
					}),
				);
				return;
			}
			if (detailSlots.length === 0) {
				detailSlots = [
					createSlotFn(context, true),
					createSlotFn(context, true),
				];
				for (const slot of detailSlots) {
					const repeatFn = () => {
						if (
							disposed ||
							activeDetailSlot !== slot ||
							detailMusicId === undefined ||
							detailTransitioning
						)
							return;
						if (
							Number.isFinite(slot.audio.duration) &&
							slot.audio.duration - slot.audio.currentTime <= crossfadeSeconds
						)
							transitionDetailFn(detailMusicId);
					};
					slot.audio.addEventListener("timeupdate", repeatFn);
					slot.audio.addEventListener("ended", () => {
						if (!disposed && activeDetailSlot === slot && detailMusicId !== undefined)
							transitionDetailFn(detailMusicId);
					});
				}
			}
			const next = detailSlots.find((slot) => slot !== activeDetailSlot)!;
			clearSlotFn(next);
			next.resourceUid = resourceUid;
			activeDetailSlot = next;
			next.gain.gain.cancelScheduledValues(context.currentTime);
			next.gain.gain.setValueAtTime(0, context.currentTime);
			runWaitFn(
				"detail",
				Effect.gen(function* () {
					yield* Effect.tryPromise(() =>
						media.loadFn(next.audio, game.getResourceUrlFn(resourceUid), () => {
							if (
								!disposed &&
								generation === detailGeneration &&
								activeDetailSlot === next
							) {
								detailMusicId = undefined;
								transitionDetailFn(undefined);
							}
						}),
					);
					yield* Effect.callback<void>((resumeFn) => {
						const readyFn = () => {
							if (!Number.isFinite(next.audio.duration) || next.audio.duration <= 0)
								return;
							next.audio.removeEventListener("loadedmetadata", readyFn);
							resumeFn(Effect.void);
						};
						next.audio.addEventListener("loadedmetadata", readyFn);
						if (next.audio.readyState >= 1) readyFn();
						return Effect.sync(() =>
							next.audio.removeEventListener("loadedmetadata", readyFn),
						);
					});
					if (disposed || generation !== detailGeneration) return;
					next.audio.currentTime =
						next.audio.duration * (0.1 + random.nextDoubleUnsafe() * 0.8);
					yield* Effect.tryPromise(() => media.playFn(next.audio));
					if (disposed || generation !== detailGeneration) return;
					// Cancel any global handoff before suspending its surviving track.
					runWaitFn("music", Effect.void);
					transitioning = false;
					rampSlotFn(next, 1);
					for (const slot of [
						...musicSlots,
						...detailSlots,
					])
						if (slot !== next) rampSlotFn(slot, 0);
					yield* Effect.sleep(crossfadeSeconds * 1000);
					if (disposed || generation !== detailGeneration) return;
					for (const slot of musicSlots) {
						if (slot === activeMusicSlot) media.pauseFn(slot.audio);
						else clearSlotFn(slot);
					}
					for (const slot of detailSlots) if (slot !== next) clearSlotFn(slot);
					detailTransitioning = false;
				}).pipe(
					Effect.catch(() =>
						Effect.sync(() => {
							if (!disposed && generation === detailGeneration) {
								detailMusicId = undefined;
								transitionDetailFn(undefined);
							}
						}),
					),
				),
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
			slot.resourceUid = resourceUid;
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
					if (detailMusicId !== undefined) {
						if (activeDetailSlot === undefined) transitionDetailFn(detailMusicId);
					} else if (activeMusicSlot === undefined) {
						startRandomMusicFn();
					}
				},
				catch: (cause) => cause,
			}),
			playFx: (cues) =>
				Effect.sync(() => {
					for (const cue of cues) playCueFn(cue);
				}),
			requestDetailMusicFx: (resourceUid) =>
				Effect.sync(() => {
					const nextId =
						resourceUid !== undefined && packagedMusicIds.has(resourceUid)
							? resourceUid
							: undefined;
					if (disposed || nextId === detailMusicId) return;
					detailMusicId = nextId;
					transitionDetailFn(nextId);
				}),
			setSoundFx: (nextSound) =>
				Effect.sync(() => {
					sound = nextSound;
					applySoundFn();
				}),
			closeFx: Effect.gen(function* () {
				if (disposed) return;
				disposed = true;
				// Join cancelled waits before their native voices and AudioContext are released.
				yield* Scope.close(waitScope, Exit.void);
				yield* Effect.tryPromise({
					try: async () => {
						for (const slot of detailSlots) clearSlotFn(slot);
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
			}).pipe(Effect.ensuring(media.closeFx), Effect.uninterruptible),
		} satisfies createGameAudioRuntimeFx.Result;
	});
});
