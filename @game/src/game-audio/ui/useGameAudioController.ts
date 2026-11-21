// long-file: 304 lines; the Game audio subscription, controls, and mixer leases share one session lifetime.
import { useAtomMount, useAtomSet } from "@effect/atom-react";
import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { match } from "ts-pattern";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import type { GameAudioCue } from "~/game-audio/type/GameAudioCue";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";
import { PackageAudio } from "~/game-audio/service/PackageAudio";
import { PackageGameEngineContext } from "~/game-presentation/context/PackageGameEngineContext";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";

const logGameAudioFailureFx = (message: string, cause: Cause.Cause<unknown>) =>
	Effect.sync(() => {
		const failure = readExactCauseFailureFn(cause);
		console.error(message, Option.isSome(failure) ? failure.value : cause);
	});

/** Audio is best effort: a non-interrupt failure is logged and gameplay continues. */
const reportGameAudioFailureFx = <A, E, R>(effect: Effect.Effect<A, E, R>, message: string) =>
	effect.pipe(
		Effect.catchCause((cause) =>
			Cause.hasInterruptsOnly(cause) ? Effect.void : logGameAudioFailureFx(message, cause),
		),
	);

const useGameAudioAtoms = (game: GameEngine, directory: GameDirectoryDescriptor | undefined) =>
	useMemo(() => {
		const audioAtom = RendererCommandRuntime.atom((get) =>
			Effect.gen(function* () {
				const context = yield* Effect.context<never>();
				const runSyncFn = Effect.runSyncWith(context);
				let unregisterFn: (() => void) | null = null;
				const shared = yield* Effect.serviceOption(PackageAudio);
				const audio = yield* Effect.acquireRelease(
					Effect.suspend(() => {
						if (game.presentation.isRetiredFn()) return Effect.interrupt;
						return directory !== undefined && Option.isSome(shared)
							? shared.value.acquireFx(directory)
							: createGameAudioRuntimeFx({
									game,
									sound: get.once(SoundSettingsAtom),
								});
					}),
					(audio) =>
						reportGameAudioFailureFx(
							audio.closeFx,
							"Serakki game audio disposal failed; gameplay continues.",
						).pipe(Effect.ensuring(Effect.sync(() => unregisterFn?.()))),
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
						reportGameAudioFailureFx(
							audio.setSoundFx(get.once(SoundSettingsAtom)),
							"Serakki game audio sound update failed; gameplay continues.",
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
				const applyPlaylistFn = () => {
					if (!active) return;
					runSyncFn(
						reportGameAudioFailureFx(
							audio.setPlaylistFx(game.getStatusFn().currentPlaylistUid ?? undefined),
							"Serakki playlist update failed; gameplay continues.",
						),
					);
				};
				yield* Effect.acquireRelease(
					Effect.sync(() => game.subscribeStatusFn(applyPlaylistFn)),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				);
				applyPlaylistFn();
				// Observe before reading the latest mix; acquisition may have outlived several changes.
				applySoundFn();
				return audio;
			}),
		).pipe(Atom.setIdleTTL(0));
		const unlockAtom = RendererCommandRuntime.fn(
			(_: void, get) =>
				reportGameAudioFailureFx(
					get.result(audioAtom).pipe(Effect.flatMap((audio) => audio.unlockFx)),
					"Serakki game audio unlock failed; gameplay continues.",
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));
		const prepareAtom = RendererCommandRuntime.fn(
			(_: void, get) =>
				reportGameAudioFailureFx(
					get.result(audioAtom).pipe(Effect.flatMap((audio) => audio.prepareFx)),
					"Serakki game audio preparation failed; gameplay continues.",
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));
		const playBatchAtom = RendererCommandRuntime.fn(
			(cues: readonly GameAudioCue[], get) =>
				reportGameAudioFailureFx(
					get
						.result(audioAtom)
						.pipe(
							Effect.flatMap((audio) =>
								cues.length === 0 ? Effect.void : audio.playFx(cues),
							),
						),
					"Serakki game audio batch failed; gameplay continues.",
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));
		return {
			audioAtom,
			playBatchAtom,
			prepareAtom,
			unlockAtom,
		};
	}, [
		game,
		directory,
	]);

export namespace useGameAudioController {
	export interface Output {
		readonly control: GameAudioControl;
	}
}

/** Binds exact-session cues and playlist selection; native installed Games borrow document playback. */
export const useGameAudioController = (): useGameAudioController.Output => {
	const currentGame = useGameEngine();
	const installed = useContext(PackageGameEngineContext);
	// Studio metadata wrappers retain this exact session's immutable audio and event capabilities.
	const game = useMemo(
		() => currentGame,
		[
			currentGame.sessionId,
		],
	);
	const audioAtoms = useGameAudioAtoms(game, installed?.directory);
	const activeAudioAtomsRef = useRef<typeof audioAtoms | null>(null);
	useAtomMount(audioAtoms.audioAtom);
	const prepareFn = useAtomSet(audioAtoms.prepareAtom);
	const unlockFn = useAtomSet(audioAtoms.unlockAtom);
	const playBatchFn = useAtomSet(audioAtoms.playBatchAtom);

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
		let publicationId = game.getViewFn().publicationId;
		return game.subscribeViewFn(() => {
			const frame = game.getViewFn();
			if (frame.publicationId <= publicationId) return;
			publicationId = frame.publicationId;
			if (game.presentation.isRetiredFn() || activeAudioAtomsRef.current !== audioAtoms)
				return;
			const cues: GameAudioCue[] =
				frame.presentation === "reset"
					? []
					: frame.view.hints.flatMap((hint) =>
							match(hint)
								.with(
									{
										kind: "audio",
									},
									({ event, strength }) => [
										{
											event,
											strength,
										},
									],
								)
								.otherwise(() => []),
						);
			const observationRevision = game.getBoardObservationRevisionFn();
			const navigation = frame.liveCurrentSpaceChanged;
			if (
				navigation !== null &&
				observationRevision !== null &&
				frame.viewRevision >= observationRevision
			) {
				const spaceInit = GameEventEnumSchema.enum.SpaceInit;
				const event =
					navigation.initialized && game.config.sfx?.events[spaceInit] !== undefined
						? spaceInit
						: GameEventEnumSchema.enum.CurrentSpaceChanged;
				cues.push({
					event,
					strength: 1,
				});
			}
			if (cues.length > 0) playBatchFn(cues);
		});
	}, [
		game,
		audioAtoms,
		playBatchFn,
	]);

	const playSfxEventFn = useCallback(
		(event: PresentationSfxEventEnumSchema.Type) => {
			if (!game.presentation.isRetiredFn() && activeAudioAtomsRef.current === audioAtoms)
				playBatchFn([
					{
						event,
						strength: 1,
					},
				]);
		},
		[
			audioAtoms,
			game,
			playBatchFn,
		],
	);
	const control = useMemo(
		() => ({
			playSfxEventFn,
		}),
		[
			playSfxEventFn,
		],
	);

	return {
		control,
	};
};
