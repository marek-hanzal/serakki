import { createContext } from "react";
import type { GameInteractionControl } from "~/tile-interaction/type/GameInteractionControl";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";

export namespace PixiGameRuntimeContext {
	export interface Value {
		readonly interaction: GameInteractionControl;
		readonly textures: TextureStore;
	}
}

export const PixiGameRuntimeContext = createContext<PixiGameRuntimeContext.Value | undefined>(
	undefined,
);
