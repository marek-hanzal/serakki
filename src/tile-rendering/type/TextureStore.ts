import type { Effect } from "effect";
import type { Texture } from "pixi.js";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";

export namespace TextureStore {
	export interface Lease {
		readonly textureFx: Effect.Effect<Texture, unknown, never>;
		readonly normalTextureFx?: Effect.Effect<Texture, unknown, never>;
		readonly surfaceTextureFx?: Effect.Effect<Texture, unknown, never>;
		readonly emissiveTextureFx?: Effect.Effect<Texture, unknown, never>;
		readonly bloomTextureFx?: Effect.Effect<Texture, unknown, never>;
		readonly glowTextureFx?: Effect.Effect<Texture, unknown, never>;
		readonly glowBloomTextureFx?: Effect.Effect<Texture, unknown, never>;
		readonly shadowTextureFx: Effect.Effect<Texture, unknown, never>;
		readonly occlusionTextureFx: Effect.Effect<Texture, unknown, never>;
		readonly releaseFn: () => void;
	}
}

export interface TextureStore {
	readonly acquireMaterialFn: (
		material: ArtworkMaterial,
		options?: {
			readonly shadow?: boolean;
		},
	) => TextureStore.Lease;
	readonly acquireFn: (
		url: MediaUrl,
		options?: {
			readonly shadow?: boolean;
		},
	) => TextureStore.Lease;
	readonly closeFx: Effect.Effect<void, unknown, never>;
}
