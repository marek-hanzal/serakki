import { createContext } from "react";

import type { GameEngine } from "~/playable-game/type/GameEngine";

/** Exact playable session injected by a game or studio-game ownership boundary. */
export const GameEngineContext = createContext<GameEngine | undefined>(undefined);
