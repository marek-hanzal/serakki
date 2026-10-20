import { Effect, Exit, Scope } from "effect";
import { useEffect, useMemo } from "react";

import { useGameAudioControl } from "~/game-audio/ui/useGameAudioControl";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { GameEngine } from "~/playable-game/type/GameEngine";

export namespace useItemDetailMusic {
	export interface Props {
		readonly game: GameEngine;
		readonly readStateFn: () => ItemDetailControl.State;
		readonly subscribeFn: (notifyFn: () => void) => () => void;
		readonly isCurrentFn: () => boolean;
	}
}

/** Projects canonical Detail and Runtime directly into the session's existing mixer. */
export const useItemDetailMusic = ({
	game,
	readStateFn,
	subscribeFn,
	isCurrentFn,
}: useItemDetailMusic.Props) => {
	const { requestDetailMusicFn } = useGameAudioControl();
	const session = useMemo(
		() => game,
		[
			game.committedTransitionAtom,
		],
	);
	// Bind after parent Audio layout activation. Later updates never wait for a React render.
	useEffect(() => {
		let active = true;
		const projectFn = () => {
			if (!active || !isCurrentFn()) return;
			const state = readStateFn();
			if (state.phase !== "entering" && state.phase !== "open") {
				requestDetailMusicFn(undefined);
				return;
			}
			const { target } = state;
			const music =
				target.kind === "definition"
					? session.config.itemById.get(target.itemUid)?.music
					: session.getSnapshotFn().items.find((item) => item.id === target.itemId)?.item
							.music;
			requestDetailMusicFn(music);
		};
		const scope = RendererRuntime.runSync(Scope.make());
		const releaseFx = Effect.sync(() => {
			active = false;
		}).pipe(Effect.andThen(Scope.close(scope, Exit.void)));
		RendererRuntime.runSync(
			Effect.gen(function* () {
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => requestDetailMusicFn(undefined)),
				);
				yield* Effect.acquireRelease(
					Effect.sync(() => subscribeFn(projectFn)),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				);
				yield* Effect.acquireRelease(
					Effect.sync(() => session.subscribeTransitionsFn(projectFn)),
					(unsubscribeFn) => Effect.sync(unsubscribeFn),
				);
				// Both subscriptions precede the read; replay is current intent, never historical audio.
				projectFn();
			}).pipe(
				Scope.provide(scope),
				Effect.onError(() => releaseFx),
			),
		);
		return () => RendererRuntime.runSync(releaseFx);
	}, [
		session,
		readStateFn,
		subscribeFn,
		isCurrentFn,
		requestDetailMusicFn,
	]);
};
