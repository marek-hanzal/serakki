/** Board grid geometry in world pixels; the Board is anchored at the world origin. */
export interface SurfaceLayout {
	readonly cellSize: number;
	readonly columns: number;
	readonly height: number;
	readonly rows: number;
	readonly width: number;
}
