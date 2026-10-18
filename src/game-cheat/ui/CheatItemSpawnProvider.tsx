import { RegistryContext, useAtom } from "@effect/atom-react";
import { type PropsWithChildren, use, useCallback, useLayoutEffect, useMemo } from "react";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { CheatItemSpawnCommandAtom } from "~/game-cheat/atom/CheatItemSpawnCommandAtom";
import {
	CheatItemSpawnContext,
	type CheatItemSpawnControl,
} from "~/game-cheat/context/CheatItemSpawnContext";

/** Keeps one Cheat spawn observer and synchronous admission owner alive across Game child routes. */
export const CheatItemSpawnProvider = ({
	children,
	game,
}: PropsWithChildren<{
	readonly game: PlayableGame;
}>) => {
	const registry = use(RegistryContext);
	// Editor metadata wrappers retain the session and every accepted command's owner.
	const owner = useMemo(
		() => ({
			commandAtom: CheatItemSpawnCommandAtom(game),
			active: false,
		}),
		[
			game.committedTransitionAtom,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const [state, runCommandFn] = useAtom(owner.commandAtom);
	const readStateFn = useCallback(
		() => registry.get(owner.commandAtom),
		[
			registry,
			owner,
		],
	);
	const requestFn = useCallback(
		(itemUid: string) => {
			if (!owner.active) return;
			runCommandFn({
				kind: "spawn",
				itemUid,
			});
		},
		[
			owner,
			runCommandFn,
		],
	);
	const resetFn = useCallback(() => {
		if (!owner.active) return;
		runCommandFn({
			kind: "reset",
		});
	}, [
		owner,
		runCommandFn,
	]);

	const control = useMemo<CheatItemSpawnControl>(
		() => ({
			readStateFn,
			requestFn,
			resetFn,
			state,
		}),
		[
			readStateFn,
			requestFn,
			resetFn,
			state,
		],
	);

	return (
		<CheatItemSpawnContext.Provider value={control}>{children}</CheatItemSpawnContext.Provider>
	);
};
