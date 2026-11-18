/** Decoded albedo coverage in source-image coordinates, with exclusive right/bottom edges. */
export interface ArtworkBounds {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}
