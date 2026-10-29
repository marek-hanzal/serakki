/** Unclamped RGB energy in authored color units; one white source at full strength contributes 1 per channel. */
export interface LightRadiance {
	readonly red: number;
	readonly green: number;
	readonly blue: number;
}
