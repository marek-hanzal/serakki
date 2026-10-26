import { createContext } from "react";
import type { PackTranslationIndex } from "~/pack-translation/type/PackTranslationIndex";

/** Installed Games and the explicit Studio Board preview borrow this index; authoring stays English. */
export const GamePackTranslationContext = createContext<PackTranslationIndex | undefined>(
	undefined,
);
