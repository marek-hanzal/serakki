import type { Light } from "~/lighting/type/Light";

/** A source in continuous Board-cell coordinates. The caller owns source and Item identity. */
export interface PointLight extends Light {
	readonly id: string;
	readonly ownerId: string;
	readonly x: number;
	readonly y: number;
	readonly radius: number;
}
