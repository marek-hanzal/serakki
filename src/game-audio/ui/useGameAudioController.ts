import { useAtomMount, useAtomSet } from "@effect/atom-react";
import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import { readVisibleGameAudioCuesFn } from "~/game-audio/fn/readVisibleGameAudioCuesFn";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";

const useGameAudioAtoms = (game: GameEngine) =>
	useMemo(() => {
		const logGameAudioFailureFx = (message: string, cause: Cause.Cause<unknown>) =>
			Effect.sync(() => {
				const failure = readExactCauseFailureFn(cause);
				console.error(message, Option.isSome(failure) ? failure.value : cause);
			});
		const audioAtom = RendererCommandRuntime.atom((get) =>
			Effect.gen(function* () {
				const context = yield* Effect.context<never>();
				const runSyncFn = Effect.runSyncWith(context);
				let unregisterFn: (() => void) | null = null;
				const audio = yield* Effect.acquireRelease(
					Effect.suspend(() =>
						createGameAudioRuntimeFx({
							game,
							sound: get.once(SoundSettingsAtom),
						}),
					),
					(audio) =>
						audio.closeFx.pipe(
							Effect.catchCause((cause) =>
								Cause.hasInterruptsOnly(cause)
									? Effect.void
									: logGameAudioFailureFx(
											"Serakki game audio disposal failed; gameplay continues.",
											cause,
										),
							),
							Effect.ensuring(Effect.sync(() => unregisterFn?.())),
						),
					{
						interruptible: true,
					},
				);
				let active = true;
				const retireAudioFx = Effect.sync(() => {
					active = false;
				}).pipe(
					Effect.andThen(audio.closeFx),
					Effect.catchCause((cause) =>
						logGameAudioFailureFx(
							"Serakki game audio retirement failed; gameplay continues.",
							cause,
						),
					),
				);
				unregisterFn = yield* game.presentation.registerFx(retireAudioFx);
				if (unregisterFn === null) {
					yield* retireAudioFx;
					return yield* Effect.interrupt;
				}

				const applySoundFn = () => {
					if (!active) return;
					runSyncFn(
						audio
							.setSoundFx(get.once(SoundSettingsAtom))
							.pipe(
								Effect.catchCause((cause) =>
									Cause.hasInterruptsOnly(cause)
										? Effect.void
										: logGameAudioFailureFx(
												"Serakki game audio sound update failed; gameplay continues.",
												cause,
											),
								),
							),
					);
				};
				yield* Effect.acquireRelease(
					Effect.sync(() => get.registry.subscribe(SoundSettingsAtom, applySoundFn)),
					(unsubscribeFn) =>
						Effect.sync(() => {
							active = false;
							unsubscribeFn();
						}),
				);
				// The replay selects saved music before unlock; event-free commits can change it later.
				yield* Effect.acquireRelease(
					Effect.sync(() =>
						game.subscribeTransitionsFn((transition) => {
							if (!active) return;
							runSyncFn(
								audio
									.setPlaylistFx(transition.runtime.currentPlaylistUid)
									.pipe(
										Effect.catchCause((cause) =>
											Cause.hasInterruptsOnly(cause)
												? Effect.void
												: logGameAudioFailureFx(
														"Serakki playlist update failed; gameplay continues.",
														cause,
													),
										),
									),
							);
						}),
					),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				);
				// Observe before reading the latest mix; acquisition may have outlived several changes.
				applySoundFn();
				return audio;
			}),
		).pipe(Atom.setIdleTTL(0));
		const unlockAtom = RendererCommandRuntime.fn(
			(_: void, get) =>
				get.result(audioAtom).pipe(
					Effect.flatMap((audio) => audio.unlockFx),
					Effect.catchCause((cause) =>
						Cause.hasInterruptsOnly(cause)
							? Effect.void
							: logGameAudioFailureFx(
									"Serakki game audio unlock failed; gameplay continues.",
									cause,
								),
					),
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));
		const prepareAtom = RendererCommandRuntime.fn(
			(_: void, get) =>
				get.result(audioAtom).pipe(
					Effect.flatMap((audio) => audio.prepareFx),
					Effect.catchCause((cause) =>
						Cause.hasInterruptsOnly(cause)
							? Effect.void
							: logGameAudioFailureFx(
									"Serakki game audio preparation failed; gameplay continues.",
									cause,
								),
					),
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));
		const playBatchAtom = RendererCommandRuntime.fn(
			(transition: CommittedTransitionSchema.Type, get) =>
				get.result(audioAtom).pipe(
					Effect.flatMap((audio) => {
						const cues = readVisibleGameAudioCuesFn(transition, game.config.itemById);
						return cues.length === 0 ? Effect.void : audio.playFx(cues);
					}),
					Effect.catchCause((cause) =>
						Cause.hasInterruptsOnly(cause)
							? Effect.void
							: logGameAudioFailureFx(
									"Serakki game audio batch failed; gameplay continues.",
									cause,
								),
					),
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));
		const playSfxEventAtom = RendererCommandRuntime.fn(
			(event: PresentationSfxEventEnumSchema.Type, get) =>
				get.result(audioAtom).pipe(
					Effect.flatMap((audio) =>
						audio.playFx([
							{
								event,
								strength: 1,
							},
						]),
					),
					Effect.catchCause((cause) =>
						Cause.hasInterruptsOnly(cause)
							? Effect.void
							: logGameAudioFailureFx(
									"Serakki game audio cue failed; gameplay continues.",
									cause,
								),
					),
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));
		const requestDetailMusicAtom = RendererCommandRuntime.fn(
			(resourceUid: string | undefined, get) =>
				get.result(audioAtom).pipe(
					Effect.flatMap((audio) => audio.requestDetailMusicFx(resourceUid)),
					Effect.catchCause((cause) =>
						Cause.hasInterruptsOnly(cause)
							? Effect.void
							: logGameAudioFailureFx(
									"Serakki detail music failed; gameplay continues.",
									cause,
								),
					),
				),
		).pipe(Atom.setIdleTTL(0));
		return {
			audioAtom,
			playBatchAtom,
			playSfxEventAtom,
			prepareAtom,
			requestDetailMusicAtom,
			unlockAtom,
		};
	}, [
		game,
	]);

export namespace useGameAudioController {
	export interface Output {
		readonly control: GameAudioControl;
	}
}

/** Owns one failure-isolated packaged-audio runtime for the current Game route. */
export const useGameAudioController = (): useGameAudioController.Output => {
	const currentGame = useGameEngine();
	// Studio metadata wrappers retain this exact session's immutable audio and event capabilities.
	const game = useMemo(
		() => currentGame,
		[
			currentGame.committedTransitionAtom,
		],
	);
	const audioAtoms = useGameAudioAtoms(game);
	const activeAudioAtomsRef = useRef<typeof audioAtoms | null>(null);
	useAtomMount(audioAtoms.audioAtom);
	const prepareFn = useAtomSet(audioAtoms.prepareAtom);
	const unlockFn = useAtomSet(audioAtoms.unlockAtom);
	const playBatchFn = useAtomSet(audioAtoms.playBatchAtom);
	const playSfxEventAtomFn = useAtomSet(audioAtoms.playSfxEventAtom);
	const requestDetailMusicAtomFn = useAtomSet(audioAtoms.requestDetailMusicAtom);

	useLayoutEffect(() => {
		activeAudioAtomsRef.current = audioAtoms;
		return () => {
			if (activeAudioAtomsRef.current === audioAtoms) activeAudioAtomsRef.current = null;
		};
	}, [
		audioAtoms,
		game,
	]);

	useEffect(() => {
		if (game.presentation.isRetiredFn()) return;
		prepareFn();
		unlockFn();
	}, [
		prepareFn,
		unlockFn,
		game,
	]);

	useEffect(() => {
		const onUnlockFn = () => {
			if (!game.presentation.isRetiredFn() && activeAudioAtomsRef.current === audioAtoms)
				unlockFn();
		};
		window.addEventListener("pointerdown", onUnlockFn, true);
		window.addEventListener("keydown", onUnlockFn, true);
		return () => {
			window.removeEventListener("pointerdown", onUnlockFn, true);
			window.removeEventListener("keydown", onUnlockFn, true);
		};
	}, [
		audioAtoms,
		unlockFn,
		game,
	]);

	useEffect(() => {
		let replay = true;
		return game.subscribeTransitionsFn((transition) => {
			// Transition subscriptions replay the current snapshot; its events are not live audio.
			if (replay) {
				replay = false;
				return;
			}
			if (
				!game.presentation.isRetiredFn() &&
				transition.events.length > 0 &&
				activeAudioAtomsRef.current === audioAtoms
			)
				playBatchFn(transition);
		});
	}, [
		game,
		audioAtoms,
		playBatchFn,
	]);

	const playSfxEventFn = useCallback(
		(event: PresentationSfxEventEnumSchema.Type) => {
			if (!game.presentation.isRetiredFn() && activeAudioAtomsRef.current === audioAtoms)
				playSfxEventAtomFn(event);
		},
		[
			audioAtoms,
			game,
			playSfxEventAtomFn,
		],
	);
	const requestDetailMusicFn = useCallback(
		(resourceUid: string | undefined) => {
			if (!game.presentation.isRetiredFn() && activeAudioAtomsRef.current === audioAtoms)
				requestDetailMusicAtomFn(resourceUid);
		},
		[
			audioAtoms,
			game,
			requestDetailMusicAtomFn,
		],
	);
	const control = useMemo(
		() => ({
			playSfxEventFn,
			requestDetailMusicFn,
		}),
		[
			playSfxEventFn,
			requestDetailMusicFn,
		],
	);

	return {
		control,
	};
};
