/** Ordered Board command log plus screenshots captured from the visible Editor scene. */
export interface BoardCommandBatchResult {
	readonly text: string;
	readonly screenshots: ReadonlyArray<{
		readonly id: string;
		readonly dataUrl: string;
	}>;
}
