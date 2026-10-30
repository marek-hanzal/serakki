import type { Container, Filter, Graphics, Sprite, Text, Texture, UniformGroup } from "pixi.js";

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
	readonly composite: Sprite;
	readonly primaryLighting: createArtworkLightingFx.Owner;
	readonly compositeLighting: createArtworkLightingFx.Owner;
	primaryNormal?: Texture;
	compositeNormal?: Texture;
	primarySurface?: Texture;
	compositeSurface?: Texture;
	/** Detached mask handles share this face's texture leases; the light renderer only borrows them. */
	readonly primaryShadow: Sprite;
	readonly compositeShadow: Sprite;
	readonly primaryOcclusion: Sprite;
	readonly compositeOcclusion: Sprite;
	readonly effectSprite?: Sprite;
	readonly unitsFadeFilter: Filter;
	readonly unitsFadeUniforms: UniformGroup<{
		uColorFraction: {
			value: number;
			type: "f32";
		};
	}>;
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
		readonly secondaryInset: number;
	};
	occlusionPose?: {
		readonly artwork: NonNullable<ActorVisual["artworkLayout"]>;
		readonly factor: number;
	};
	effectLayout?: {
		readonly center: number;
		readonly size: number;
		readonly offsetX: number;
		readonly offsetY: number;
		readonly color: NonNullable<TileActorItem["effect"]>["color"];
		readonly intensity: number;
		readonly blend: NonNullable<TileActorItem["effect"]>["blend"];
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
