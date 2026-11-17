/** Exact Node-API byte surface of the C++ engine. */
export interface NativeGameEngine {
	command(input: Uint8Array): Uint8Array;
	query(input: Uint8Array): Uint8Array;
	control(input: Uint8Array): Uint8Array;
	snapshot(): Uint8Array;
	diagnostics(): Uint8Array;
	free(): void;
}
