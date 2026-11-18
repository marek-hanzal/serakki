/** Clock-derived celestial shadow pose in authored Board coordinates. */
export interface CelestialBody {
	readonly kind: "sun" | "moon";
	readonly angle: number;
	readonly strength: number;
}
