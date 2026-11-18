import { createContext } from "react";

import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

/** The visible panel's exact projection survives its cosmetic handoff; it grants no command authority. */
export const ItemDetailProjectionContext = createContext<GameViewSchema.Detail | undefined>(
	undefined,
);
