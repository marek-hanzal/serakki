// long-file: 255 lines; one exact-session audio binding: the borrowed mixer lease, its retirement, playlist, unlock and cue routing share one atom lifetime.
import { useAtomMount, useAtomSet } from "@effect/atom-react";
import { Cause, Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import {
	type PropsWithChildren,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
} from "react";
import { match } from "ts-pattern";

import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { GameAudioCue } from "~/game-audio/type/GameAudioCue";
import type { GameAudioLease } from "~/game-audio/type/GameAudioLease";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import type { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";

export namespace GameAudio {
	export interface Props {
		/**
		 * The host's mixer for this exact session, run with the renderer services and this
		 * registry; a stable identity keeps that mixer across renders.
		 */
		readonly acquireFx: (game: GameEngine) => Effect.Effect<GameAudioLease, unknown, unknown>;
	}
}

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

const useGameAudioAtoms = (game: GameEngine, acquireFx: GameAudio.Props["acquireFx"]) =>
	useMemo(() => {
		const audioAtom = RendererCommandRuntime.atom((get) =>
			Effect.gen(function* () {
				const context = yield* Effect.context<never>();
				const runSyncFn = Effect.runSyncWith(context);
				let unregisterFn: (() => void) | null = null;
				const audio = yield* Effect.acquireRelease(
					Effect.suspend(() =>
						game.presentation.isRetiredFn()
							? Effect.interrupt
							: acquireFx(game).pipe(
									Effect.provideService(AtomRegistry.AtomRegistry, get.registry),
								),
					),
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
					(unsubscribeFn) =>
						Effect.sync(() => {
							active = false;
							unsubscribeFn();
						}),
				);
				applyPlaylistFn();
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
		const playBatchAtom = RendererCommandRuntime.fn(
			(cues: readonly GameAudioCue[], get) =>
				reportGameAudioFailureFx(
					get.result(audioAtom).pipe(Effect.flatMap((audio) => audio.playFx(cues))),
					"Serakki game audio batch failed; gameplay continues.",
				),
			{
				concurrent: true,
			},
		).pipe(Atom.setIdleTTL(0));
		return {
			audioAtom,
			playBatchAtom,
			unlockAtom,
		};
	}, [
		game,
		acquireFx,
	]);

/**
 * Binds exact-session cues and playlist selection to the host's mixer. The first unlock follows
 * the session's playlist, so its music starts from that playlist.
 */
export const GameAudio = ({ acquireFx, children }: PropsWithChildren<GameAudio.Props>) => {
	const currentGame = useGameEngine();
	// Metadata wrappers retain this exact session's immutable audio and event capabilities.
	const game = useMemo(
		() => currentGame,
		[
			currentGame.sessionId,
		],
	);
	const audioAtoms = useGameAudioAtoms(game, acquireFx);
	const activeAudioAtomsRef = useRef<typeof audioAtoms | null>(null);
	useAtomMount(audioAtoms.audioAtom);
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
		unlockFn();
	}, [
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
									({ event, strengthQuarters }) => [
										{
											event,
											strengthQuarters,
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
					strengthQuarters: 4,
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
						strengthQuarters: 4,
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
	return <GameAudioContext.Provider value={control}>{children}</GameAudioContext.Provider>;
};
