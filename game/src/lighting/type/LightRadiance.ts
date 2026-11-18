/** Unclamped linear RGB energy; a white source at power 1 contributes 1 per channel at its center. */
export interface LightRadiance {
	readonly red: number;
	readonly green: number;
	readonly blue: number;
}
