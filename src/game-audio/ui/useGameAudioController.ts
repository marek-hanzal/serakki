import { useAtomMount, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import type { SoundSettings } from "~/application-settings/type/SoundSettings";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import { readVisibleGameAudioCuesFn } from "~/game-audio/fn/readGameAudioCuesFn";
import type { GameAudioControl } from "~/game-audio/context/GameAudioContext";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";

const useGameAudioAtoms = (game: GameEngine, initialSound: SoundSettings) =>
	useMemo(() => {
		const logGameAudioFailureFx = (message: string, cause: Cause.Cause<unknown>) =>
			Effect.sync(() => {
				const failure = readExactCauseFailureFn(cause);
				console.error(message, Option.isSome(failure) ? failure.value : cause);
			});
		const audioAtom = RendererCommandRuntime.atom(
			Effect.acquireRelease(
				Effect.suspend(() =>
					createGameAudioRuntimeFx({
						game,
						sound: initialSound,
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
					),
				{
					interruptible: true,
				},
			),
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
		const setSoundAtom = RendererCommandRuntime.fn(
			(sound: SoundSettings, get) =>
				get.result(audioAtom).pipe(
					Effect.flatMap((audio) => audio.setSoundFx(sound)),
					Effect.catch(() => Effect.void),
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));

		return {
			audioAtom,
			playBatchAtom,
			playSfxEventAtom,
			prepareAtom,
			setSoundAtom,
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
	const game = useGameEngine();
	const sound = useAtomValue(SoundSettingsAtom);
	const audioAtoms = useGameAudioAtoms(game, sound);
	const activeAudioAtomsRef = useRef<typeof audioAtoms | null>(null);
	useAtomMount(audioAtoms.audioAtom);
	const prepareFn = useAtomSet(audioAtoms.prepareAtom);
	const unlockFn = useAtomSet(audioAtoms.unlockAtom);
	const playBatchFn = useAtomSet(audioAtoms.playBatchAtom);
	const playSfxEventAtomFn = useAtomSet(audioAtoms.playSfxEventAtom);
	const requestDetailMusicAtomFn = useAtomSet(audioAtoms.requestDetailMusicAtom);
	const setSoundFn = useAtomSet(audioAtoms.setSoundAtom);

	useLayoutEffect(() => {
		activeAudioAtomsRef.current = audioAtoms;
		return () => {
			if (activeAudioAtomsRef.current === audioAtoms) activeAudioAtomsRef.current = null;
		};
	}, [
		audioAtoms,
	]);

	useEffect(() => {
		prepareFn();
		unlockFn();
	}, [
		prepareFn,
		unlockFn,
	]);

	useEffect(() => {
		setSoundFn(sound);
	}, [
		setSoundFn,
		sound,
	]);

	useEffect(() => {
		const onUnlockFn = () => {
			if (activeAudioAtomsRef.current === audioAtoms) unlockFn();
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
	]);

	useEffect(() => {
		let replay = true;
		return game.subscribeTransitionsFn((transition) => {
			// Transition subscriptions replay the current snapshot; its events are not live audio.
			if (replay) {
				replay = false;
				return;
			}
			if (transition.events.length > 0 && activeAudioAtomsRef.current === audioAtoms)
				playBatchFn(transition);
		});
	}, [
		game,
		audioAtoms,
		playBatchFn,
	]);

	const playSfxEventFn = useCallback(
		(event: PresentationSfxEventEnumSchema.Type) => {
			if (activeAudioAtomsRef.current === audioAtoms) playSfxEventAtomFn(event);
		},
		[
			audioAtoms,
			playSfxEventAtomFn,
		],
	);
	const requestDetailMusicFn = useCallback(
		(resourceUid: string | undefined) => {
			if (activeAudioAtomsRef.current === audioAtoms) requestDetailMusicAtomFn(resourceUid);
		},
		[
			audioAtoms,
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
