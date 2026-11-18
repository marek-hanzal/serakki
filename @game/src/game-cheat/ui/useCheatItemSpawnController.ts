import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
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
			game.sessionId,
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
		(itemUid: IdSchema.Type, origin?: BoardLocationSchema.Type) => {
			if (!owner.active) return;
			runCommandFn({
				kind: "spawn",
				itemUid,
				origin,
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
