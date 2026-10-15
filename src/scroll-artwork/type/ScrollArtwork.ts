/** One painted pose, optionally composed over an independently decoded background. */
export interface ScrollArtwork {
	readonly source: string;
	readonly backgroundSource?: string;
}
