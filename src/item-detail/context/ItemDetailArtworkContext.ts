import { createContext } from "react";
import type { createItemDetailArtworkFx } from "~/item-detail/fx/createItemDetailArtworkFx";

/** Null means this presentation is acquiring its owner; undefined is a missing provider. */
export const ItemDetailArtworkContext = createContext<
	createItemDetailArtworkFx.Owner | null | undefined
>(undefined);
