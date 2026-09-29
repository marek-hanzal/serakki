import { createContext } from "react";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { PackageGameEngine } from "~/installed-game/type/Game";

/** Exact playable session injected by a game or editor-game ownership boundary. */
export const GameEngineContext = createContext<GameEngine | undefined>(undefined);

/** Installed-package-only capability published by its route owner. */
export const PackageGameEngineContext = createContext<PackageGameEngine | undefined>(undefined);
