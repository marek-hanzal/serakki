import type { Effect } from "effect";
import type { Texture } from "pixi.js";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace TextureStore {
	export interface Lease {
		readonly textureFx: Effect.Effect<Texture, unknown, never>;
		readonly shadowTextureFx: Effect.Effect<Texture, unknown, never>;
		readonly occlusionTextureFx: Effect.Effect<Texture, unknown, never>;
		readonly releaseFn: () => void;
	}
}

export interface TextureStore {
	readonly acquireFn: (
		url: MediaUrl,
		options?: {
			readonly shadow?: boolean;
		},
	) => TextureStore.Lease;
	readonly closeFx: Effect.Effect<void, unknown, never>;
}
