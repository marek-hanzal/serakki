import { createContext } from "react";

import type { CheatItemSpawnCommandAtom } from "~/game-cheat/atom/CheatItemSpawnCommandAtom";

export namespace CheatItemSpawnContext {
	export interface Control {
		readonly readStateFn: () => CheatItemSpawnCommandAtom.State;
		readonly requestFn: (itemUid: string) => void;
		readonly resetFn: () => void;
		readonly state: CheatItemSpawnCommandAtom.State;
	}
}

export const CheatItemSpawnContext = createContext<CheatItemSpawnContext.Control | null>(null);
