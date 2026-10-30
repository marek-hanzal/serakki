/** Normalized position and physical Board aspect; camera zoom never enters atmospheric travel. */
export interface AtmosphereSamplePosition {
	readonly x: number;
	readonly y: number;
	readonly aspectRatio: number;
}
