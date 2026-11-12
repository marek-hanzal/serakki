import type {
	Group,
	Mesh,
	MeshBasicMaterial,
	MeshBasicNodeMaterial,
	PlaneGeometry,
	Texture,
} from "three/webgpu";
import type { Effect } from "effect";
import type { createArtworkLightingFx } from "~/tile-rendering/fx/createArtworkLightingFx";
import type { createArtworkGlowFx } from "~/tile-rendering/fx/createArtworkGlowFx";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ArtworkShadowMask } from "~/tile-rendering/type/ArtworkShadowMask";
import type { ArtworkBounds } from "~/tile-rendering/type/ArtworkBounds";

export namespace ActorVisual {
	export interface ReadyListener {
		readonly onCancelFn?: () => void;
		readonly onReadyFn: () => void;
	}
}

/** One atomically ready physical face, including its borrowed maps and shadow silhouette. */
export interface ActorVisual {
	readonly container: Group;
	readonly primary: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
	readonly opticalOcclusion: Mesh<PlaneGeometry, MeshBasicMaterial>;
	readonly primaryLighting: createArtworkLightingFx.Owner;
	readonly primaryGlow?: createArtworkGlowFx.Owner;
	advancedMapsPending: boolean;
	primaryNormal?: Texture;
	primaryTransmission?: Texture;
	primarySurface?: Texture;
	primaryEmissive?: Texture;
	primaryBloom?: Texture;
	primaryGlowTexture?: Texture;
	primaryGlowBloom?: Texture;
	alphaBounds?: ArtworkBounds;
	shadowMask?: ArtworkShadowMask;
	occlusionMask?: ArtworkShadowMask;
	readonly primaryOcclusion: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
	occlusionPose?: {
		readonly artwork: NonNullable<ActorVisual["artworkLayout"]>;
		readonly factor: number;
	};
	readonly readyListeners: Set<ActorVisual.ReadyListener>;
	readonly releaseTexturesFn: () => void;
	readonly setAdvancedMaterialsFx: (enabled: boolean) => Effect.Effect<void>;
	readonly reportCriticalFailureFn: (cause: unknown) => void;
	item: TileActorItem;
	size: number;
	opacity: number;
	closed: boolean;
	artworkLayout?: {
		readonly inset: number;
		readonly size: number;
		readonly x: number;
		readonly y: number;
		readonly visibleWidth: number;
		readonly visibleHeight: number;
	};
	textureGeneration: number;
	textureState: "destroyed" | "failed" | "loading" | "ready";
}
