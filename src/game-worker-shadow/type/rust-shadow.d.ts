declare module "virtual:serakki-rust-shadow" {
	/** Null means this application build did not opt into the experimental shadow. */
	export const loadRustShadowFn: () => Promise<
		import("~/game-worker-shadow/type/RustShadowModule").RustShadowModule | null
	>;
}
