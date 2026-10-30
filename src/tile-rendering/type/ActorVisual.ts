import type { Container, Graphics, Sprite, Text, Texture } from "pixi.js";

import type { createArtworkGlowFx } from "~/tile-rendering/fx/createArtworkGlowFx";
import type { createArtworkLightingFx } from "~/tile-rendering/fx/createArtworkLightingFx";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

export namespace ActorVisual {
	export interface ReadyListener {
		readonly onCancelFn?: () => void;
		readonly onReadyFn: () => void;
	}
}

/**
 * One atomic tile face revision.
 *
 * A canonical actor may retain several visual revisions while a replacement blends. Texture
 * readiness therefore belongs to this physical visual slot, never to the canonical actor ID.
 */
export interface ActorVisual {
	readonly container: Container;
	readonly primary: Sprite;
	readonly primaryLighting: createArtworkLightingFx.Owner;
	readonly primaryGlow?: createArtworkGlowFx.Owner;
	primaryNormal?: Texture;
	primarySurface?: Texture;
	primaryEmissive?: Texture;
	primaryBloom?: Texture;
	primaryGlowTexture?: Texture;
	primaryGlowBloom?: Texture;
	/** Detached mask handles share this face's texture leases; the light renderer only borrows them. */
	readonly primaryShadow: Sprite;
	readonly primaryOcclusion: Sprite;
	readonly badge: Text;
	readonly badgeBackground: Graphics;
	readonly readyListeners: Set<ActorVisual.ReadyListener>;
	readonly releaseTexturesFn: () => void;
	readonly reportCriticalFailureFn: (cause: unknown) => void;
	item: TileActorItem;
	size: number;
	/** Last applied Pixi values, independent of canonical metadata and texture readiness. */
	artworkLayout?: {
		readonly inset: number;
		readonly size: number;
	};
	occlusionPose?: {
		readonly artwork: NonNullable<ActorVisual["artworkLayout"]>;
		readonly factor: number;
	};
	badgeLayout?: {
		readonly label: string;
		readonly inset: number;
		readonly faceSize: number;
		readonly background: number;
		readonly foreground: number;
	} | null;
	textureGeneration: number;
	textureState: "destroyed" | "failed" | "loading" | "ready";
}
