/** Exact wasm-bindgen kernel ABI; identity recordings replay the canonical TS entropy. */
export interface RustShadowKernel {
	apply_json(operationJson: string): string;
	apply_recorded_json(operationJson: string, identitiesJson: string): string;
	checkpoint_json(): string;
	free(): void;
}

export interface RustShadowModule {
	readonly createFn: (bootstrapJson: string) => RustShadowKernel;
}
