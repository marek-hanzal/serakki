import { RegistryContext, useAtom } from "@effect/atom-react";
import { use, useCallback, useLayoutEffect, useMemo } from "react";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { CheatItemSpawnCommandAtom } from "~/game-cheat/atom/CheatItemSpawnCommandAtom";
import type { CheatItemSpawnContext } from "~/game-cheat/context/CheatItemSpawnContext";

export namespace useCheatItemSpawnController {
	export interface Props {
		readonly game: PlayableGame;
	}

	export interface Output {
		readonly control: CheatItemSpawnContext.Control;
	}
}

/** Owns the mounted spawn observer and callback lifetime; the Atom owns commands and settlement. */
export const useCheatItemSpawnController = ({
	game,
}: useCheatItemSpawnController.Props): useCheatItemSpawnController.Output => {
	const registry = use(RegistryContext);
	// Studio metadata wrappers retain the session and every accepted command's owner.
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

	const control = useMemo<CheatItemSpawnContext.Control>(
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

	return {
		control,
	};
};
