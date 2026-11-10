import { Effect } from "effect";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";

/**
 * Memoizes by exact Game identity. An Atom can refer to its own Game without pinning that Game.
 */
export const makeExactGameAtomFamilyFx = Effect.fn("makeExactGameAtomFamilyFx")(
	<GameType extends PlayableGame, Result extends object>(makeFn: (game: GameType) => Result) =>
		Effect.sync(() => {
			const atoms = new WeakMap<GameType, Result>();

			return (game: GameType) => {
				const current = atoms.get(game);
				if (current !== undefined) return current;
				const atom = makeFn(game);
				atoms.set(game, atom);
				return atom;
			};
		}),
);
