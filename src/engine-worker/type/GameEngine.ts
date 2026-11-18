/** Exact SKB2 byte surface of the C++ engine on both hosts. */
export interface GameEngine {
	command(input: Uint8Array): Uint8Array;
	query(input: Uint8Array): Uint8Array;
	control(input: Uint8Array): Uint8Array;
	snapshot(): Uint8Array;
	diagnostics(): Uint8Array;
	inspectWorld(): Uint8Array;
	free(): void;
}
