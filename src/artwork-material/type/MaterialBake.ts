import type { MaterialBakeSchema } from "~/artwork-material/schema/MaterialBakeSchema";

export interface MaterialBake {
	readonly data: MaterialBakeSchema.Type;
	readonly textures: Partial<Record<MaterialBake.Channel, Uint8Array>>;
}
export namespace MaterialBake {
	export type Channel = "surface" | "transmission" | "mask" | "bloom" | "glowBloom";
}
