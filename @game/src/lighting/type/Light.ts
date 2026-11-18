/** RGB illumination factor, independent of a renderer or any authored image. */
export interface Light {
	readonly color: number;
	readonly intensity: number;
}
