import type { Container, Filter, Graphics, MeshPlane, Sprite, Text, UniformGroup } from "pixi.js";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";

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
	readonly shadowContainer: Container;
	readonly primaryShadow: MeshPlane;
	readonly compositeShadow: MeshPlane;
	readonly primaryNightShadow: MeshPlane;
	readonly compositeNightShadow: MeshPlane;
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
	shadowLift: number;
	shadowLighting: ArtworkShadowLighting;
	/** Last applied Pixi values, independent of canonical metadata and texture readiness. */
	artworkLayout?: {
		readonly inset: number;
		readonly size: number;
		readonly secondaryInset: number;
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
