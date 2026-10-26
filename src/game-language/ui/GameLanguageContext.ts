import { createContext } from "react";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";

/** Read-only projection for player routes. Shared views outside them retain direct English copy. */
export const GameLanguageContext = createContext<GameLanguageSchema.Type>("en");
