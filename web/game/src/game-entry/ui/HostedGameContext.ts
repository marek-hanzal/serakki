import { createContext } from "react";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";

export const HostedGameNavigationContext = createContext<GameMenuNavigation | undefined>(undefined);
