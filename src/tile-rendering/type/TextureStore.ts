import type { Effect } from "effect";
import type { Texture } from "three/webgpu";
import type { ArtworkShadowMask } from "~/tile-rendering/type/ArtworkShadowMask";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { ArtworkBounds } from "~/tile-rendering/type/ArtworkBounds";

export namespace TextureStore {
	export interface AdvancedLease {
		readonly normalTextureFx?: Effect.Effect<Texture, unknown, never>;
		readonly transmissionTextureFx?: Effect.Effect<Texture | undefined, unknown, never>;
		readonly surfaceTextureFx?: Effect.Effect<Texture | undefined, unknown, never>;
		readonly releaseFn: () => void;
	}
	export interface Lease extends AdvancedLease {
		readonly textureFx: Effect.Effect<Texture, unknown, never>;
		readonly alphaBoundsFx?: Effect.Effect<ArtworkBounds, unknown, never>;
		readonly emissiveTextureFx?: Effect.Effect<Texture, unknown, never>;
		readonly bloomTextureFx?: Effect.Effect<Texture | undefined, unknown, never>;
		readonly glowTextureFx?: Effect.Effect<Texture, unknown, never>;
		readonly glowBloomTextureFx?: Effect.Effect<Texture | undefined, unknown, never>;
		readonly maskTextureFx: Effect.Effect<ArtworkShadowMask | undefined, unknown, never>;
	}
	export interface Memory {
		readonly activeDecodedTextureBytes: number;
		readonly idleDecodedTextureBytes: number;
		readonly activeDecodedTextures: number;
		readonly idleDecodedTextures: number;
		readonly pendingTextureLoads: number;
		readonly idleTextureBudgetBytes: number;
	}
	export interface Materials {
		readonly acquireMaterialFn: (
			material: ArtworkMaterial,
			options?: {
				readonly shadow?: boolean;
				readonly advancedMaterials?: boolean;
			},
		) => Lease;
		readonly acquireAdvancedMaterialFn: (material: ArtworkMaterial) => AdvancedLease;
	}
}

export interface TextureStore extends TextureStore.Materials {
	readonly readMemoryFn: () => TextureStore.Memory;
	readonly closeFx: Effect.Effect<void, unknown, never>;
}
