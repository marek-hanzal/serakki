import { createContext } from "react";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";

/** Read-only player language or view-local Board preview; other Studio views retain English. */
export const GameLanguageContext = createContext<GameLanguageSchema.Type>("en");
