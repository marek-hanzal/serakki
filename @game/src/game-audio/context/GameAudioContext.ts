import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import { createContext } from "react";

export const GameAudioContext = createContext<GameAudioControl | undefined>(undefined);
