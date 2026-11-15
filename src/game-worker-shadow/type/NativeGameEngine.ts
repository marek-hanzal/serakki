/** Exact Node-API byte surface shared by the independent Rust and C++ modules. */
export interface NativeGameEngine {
	command(input: Uint8Array): Uint8Array;
	snapshot(): Uint8Array;
	diagnostics(): Uint8Array;
	free(): void;
}
